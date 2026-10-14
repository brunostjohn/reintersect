import type { ExportZipContents } from "@reintersect/slack-export/testing";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { buildDceExportZip } from "@reintersect/discord-export/testing";
import { AgentEnvironmentEncryption, S3Service, Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3TestLayer } from "@reintersect/effect/test";
import { buildExportZip } from "@reintersect/slack-export/testing";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Cause, ConfigProvider, Effect, Layer, Option, Ref, Stream } from "effect";
import { historyModeLayer } from "#chatImport/chatMode";
import { ARCHIVE_EXPORT, ARCHIVE_IDS } from "#chatImport/discord/archive/testFixtures";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportExportInspect } from "#jobs/chatImportExportInspect";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "slack-import-inspect";

const user = (id: string, teamId: string, email: string) => ({
  id,
  team_id: teamId,
  name: id.toLowerCase(),
  real_name: `Person ${id}`,
  profile: { email, display_name: `Person ${id}` },
});

const exportContents = (teamId: string): ExportZipContents => ({
  channels: [
    { id: "C1", name: "general", is_general: true, members: ["U1", "U2"] },
    { id: "C2", name: "incident-db", members: ["U1"] },
  ],
  users: [user("U1", teamId, "ada@acme.test"), user("U2", teamId, "grace@acme.test")],
  mpims: [{ id: "G1", name: "mpdm-ada--grace--linus-1", members: ["U1", "U2", "U3"] }],
  huddleTranscripts: [{}, {}],
  integrationLogs: {
    logs: [{ app_id: "A1", app_type: "Linear", change_type: "added", date: "1700000000" }],
  },
  dayFiles: [
    {
      folder: "general",
      date: "2026-09-10",
      messages: [{ type: "message", user: "U1", text: "hi", ts: "1757462400.000100" }],
    },
    { folder: "incident-db", date: "2026-09-11", messages: [] },
  ],
});

const sharedExportContents: ExportZipContents = {
  channels: [
    { id: "C1", name: "general", is_general: true, members: ["U1"] },
    { id: "C3", name: "partner-launch", members: ["U1"] },
    { id: "C4", name: "ext-agency", members: ["U1"] },
  ],
  users: [user("U1", "T1", "ada@acme.test"), user("U9", "TPARTNER", "lin@partner.test")],
  dayFiles: [
    {
      folder: "partner-launch",
      date: "2026-09-10",
      messages: [
        { type: "message", user: "U1", user_team: "T1", text: "hi", ts: "1757462400.000100" },
        {
          type: "message",
          user: "U9",
          user_team: "TPARTNER",
          source_team: "TPARTNER",
          text: "hello",
          ts: "1757462400.000200",
        },
      ],
    },
  ],
};

const objectStore = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Service;

    const zips = new Map([
      ["parts/t1.zip", yield* buildExportZip(exportContents("T1"))],
      ["parts/t2.zip", yield* buildExportZip(exportContents("T2"))],
      ["parts/shared.zip", yield* buildExportZip(sharedExportContents)],
      ["parts/discord.zip", yield* buildDceExportZip(ARCHIVE_EXPORT)],
    ]);

    return S3Service.make({
      ...s3,
      streamObject: ({ key }) =>
        Option.match(Option.fromNullable(zips.get(key)), {
          onNone: () => Stream.make(new TextEncoder().encode("not a zip")),
          onSome: (bytes) => Stream.make(bytes),
        }),
    });
  }),
).pipe(Layer.provide(S3TestLayer));

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const SlackStub = Layer.succeed(Slack, Slack.make(makeSlackStub()));

const testLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  historyModeLayer("archive"),
  ChatImportSchedulingTest,
  objectStore,
  BunFileSystem.layer,
  EncryptionLayer,
  SlackStub,
);

const CONFIRMING_KEY = "parts/confirming.zip";

const confirmingStore = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Service;
    const db = yield* PrismaService;

    const bytes = yield* buildExportZip(exportContents("T1"));
    const confirmedAt = new Date("2026-09-20T00:00:00.000Z");
    const confirm = db.chatImport.update({
      where: { id: IMPORT_ID },
      data: { circlesConfirmedAt: confirmedAt, optionsConfirmedAt: confirmedAt },
    });

    return S3Service.make({
      ...s3,
      streamObject: () =>
        Stream.concat(Stream.drain(Stream.fromEffect(Effect.orDie(confirm))), Stream.make(bytes)),
    });
  }),
).pipe(Layer.provide(S3TestLayer));

const confirmingLayer = Layer.provideMerge(
  confirmingStore,
  Layer.mergeAll(
    MemorySchedulingNoop,
    createAllDbsLayer({ seed: true }),
    historyModeLayer("archive"),
    ChatImportSchedulingTest,
    BunFileSystem.layer,
    EncryptionLayer,
    SlackStub,
  ),
);

interface SeedOptions {
  readonly source: "oauth" | "export";
  readonly sourceWorkspaceId: string | null;
  readonly confirmed: boolean;
  readonly objectKey: string;
}

const seed = Effect.fn("test.seedInspect")(function* ({
  source,
  sourceWorkspaceId,
  confirmed,
  objectKey,
}: SeedOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source,
      sourceWorkspaceId,
      snapshotStatus: source === "oauth" ? "completed" : "idle",
      circlesConfirmedAt: confirmed ? new Date("2026-09-20T00:00:00.000Z") : null,
      optionsConfirmedAt: confirmed ? new Date("2026-09-20T00:00:00.000Z") : null,
      exportParts: {
        create: {
          id: "part-1",
          objectKey,
          fileName: "export.zip",
          sizeBytes: 1,
          status: "uploaded",
        },
      },
    },
  });
});

const inspect = ChatImportExportInspect.run({ partId: "part-1" }, Option.none());

describe("ChatImportExportInspect", () => {
  it.effect(
    "stores the manifest and schedules messages once circles and options are confirmed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* ChatImportSchedulingRecorder;

        yield* seed({
          source: "oauth",
          sourceWorkspaceId: "T1",
          confirmed: true,
          objectKey: "parts/t1.zip",
        });
        yield* inspect;

        const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
        const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
        const channels = yield* db.chatImportChannel.findMany({
          where: { importId: IMPORT_ID },
          orderBy: { sourceChannelId: "asc" },
        });

        expect(part).toMatchObject({
          status: "inspected",
          sourceWorkspaceId: "T1",
          channelCount: 2,
          dayFileCount: 2,
          newestMessageAt: new Date("2026-09-11T00:00:00.000Z"),
        });
        expect(
          Array.map(channels, ({ sourceChannelId, name }) => ({ sourceChannelId, name })),
        ).toEqual([
          { sourceChannelId: "C1", name: "general" },
          { sourceChannelId: "C2", name: "incident-db" },
        ]);
        expect(imported).toMatchObject({
          channelCount: 2,
          personCount: 2,
          snapshotStatus: "completed",
          huddleTranscriptCount: 2,
          groupDmCount: 1,
          detectedIntegrations: [{ slug: "linear", name: "Linear", source: "log" }],
        });
        expect(yield* Ref.get(recorder)).toEqual([{ job: "messages", partId: "part-1" }]);

        yield* inspect;

        expect(yield* Ref.get(recorder)).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stores the Slack workspaces each channel is shared with and each person's team", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({
        source: "export",
        sourceWorkspaceId: null,
        confirmed: false,
        objectKey: "parts/shared.zip",
      });
      yield* inspect;

      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
        select: { name: true, sharedWithTeamIds: true, reconnectAfterImport: true },
      });
      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceUserId: "asc" },
        select: { sourceUserId: true, sourceWorkspaceId: true },
      });

      expect(channels).toEqual([
        { name: "general", sharedWithTeamIds: [], reconnectAfterImport: false },
        { name: "partner-launch", sharedWithTeamIds: ["TPARTNER"], reconnectAfterImport: true },
        { name: "ext-agency", sharedWithTeamIds: [], reconnectAfterImport: false },
      ]);
      expect(people).toEqual([
        { sourceUserId: "U1", sourceWorkspaceId: "T1" },
        { sourceUserId: "U9", sourceWorkspaceId: "TPARTNER" },
      ]);
      expect(
        yield* db.chatImportSharedTeam.findMany({
          where: { importId: IMPORT_ID },
          select: { sourceWorkspaceId: true, name: true, iconUrl: true },
        }),
      ).toEqual([{ sourceWorkspaceId: "TPARTNER", name: null, iconUrl: null }]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("sends a Discord part to the DiscordChatExporter inspect", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* db.chatImport.create({
        data: {
          id: IMPORT_ID,
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
          provider: "discord",
          source: "export",
          exportParts: {
            create: {
              id: "part-1",
              objectKey: "parts/discord.zip",
              fileName: "discord.zip",
              sizeBytes: 1,
              status: "uploaded",
            },
          },
        },
      });
      yield* inspect;

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "inspected", sourceWorkspaceId: ARCHIVE_IDS.guild });
      expect(imported).toMatchObject({
        sourceWorkspaceName: "Acme Guild",
        snapshotStatus: "completed",
        wizardStep: "circles",
        channelCount: 2,
      });
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "memberSuggestions", importId: IMPORT_ID, run: "archive-0" },
        { job: "proposal", importId: IMPORT_ID, request: 0 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the part when the export belongs to another Slack workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({
        source: "oauth",
        sourceWorkspaceId: "T1",
        confirmed: true,
        objectKey: "parts/t2.zip",
      });
      yield* inspect;

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const channels = yield* db.chatImportChannel.count({ where: { importId: IMPORT_ID } });

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "failed", failureCode: "exportWorkspaceMismatch" });
      expect(channels).toBe(0);
      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "export",
        failureCode: "exportWorkspaceMismatch",
        messagesStatus: "failed",
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("completes the snapshot of an export import and queues the circle proposal", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({
        source: "export",
        sourceWorkspaceId: null,
        confirmed: false,
        objectKey: "parts/t2.zip",
      });
      yield* inspect;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        sourceWorkspaceId: "T2",
        snapshotStatus: "completed",
        proposalStatus: "queued",
        channelCount: 2,
      });
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "proposal", importId: IMPORT_ID, request: 0 },
        { job: "avatars", importId: IMPORT_ID },
        { job: "memberSuggestions", importId: IMPORT_ID, run: "part-part-1" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks an unreadable part as an invalid export", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({
        source: "oauth",
        sourceWorkspaceId: "T1",
        confirmed: true,
        objectKey: "parts/bad.zip",
      });
      yield* inspect;

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "failed", failureCode: "exportInvalid" });
      expect(imported).toMatchObject({ status: "failed", messagesStatus: "failed" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the import going when another part is still uploading", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({
        source: "oauth",
        sourceWorkspaceId: "T1",
        confirmed: true,
        objectKey: "parts/bad.zip",
      });
      yield* db.chatImportExportPart.create({
        data: {
          id: "part-2",
          importId: IMPORT_ID,
          objectKey: "parts/t1.zip",
          fileName: "export-2.zip",
          sizeBytes: 1,
        },
      });
      yield* inspect;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ status: "active", messagesStatus: "idle" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks the part failed and settles the import when the job runs out of attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({
        source: "oauth",
        sourceWorkspaceId: "T1",
        confirmed: true,
        objectKey: "parts/t1.zip",
      });
      yield* ChatImportExportInspect.onFinalFailure?.({ partId: "part-1" }, Cause.die("boom")) ??
        Effect.void;

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "failed", failureCode: "internal" });
      expect(imported).toMatchObject({ status: "failed", failedStage: "export" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules messages when the options were confirmed while the zip was read", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({
        source: "oauth",
        sourceWorkspaceId: "T1",
        confirmed: false,
        objectKey: CONFIRMING_KEY,
      });
      yield* inspect;

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

      expect(part.status).toBe("inspected");
      expect(yield* Ref.get(recorder)).toEqual([{ job: "messages", partId: "part-1" }]);
    }).pipe(Effect.provide(confirmingLayer)),
  );

  it.effect.each(["queued", "running", "failed"] as const)(
    "does not schedule messages while the circles track is %s",
    (circlesStatus) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* ChatImportSchedulingRecorder;

        yield* seed({
          source: "oauth",
          sourceWorkspaceId: "T1",
          confirmed: true,
          objectKey: "parts/t1.zip",
        });
        yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { circlesStatus } });
        yield* inspect;

        const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

        expect(part.status).toBe("inspected");
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules messages once circle creation completed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({
        source: "oauth",
        sourceWorkspaceId: "T1",
        confirmed: true,
        objectKey: "parts/t1.zip",
      });
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { circlesStatus: "completed" },
      });
      yield* inspect;

      expect(yield* Ref.get(recorder)).toEqual([{ job: "messages", partId: "part-1" }]);
    }).pipe(Effect.provide(testLayer)),
  );
});
