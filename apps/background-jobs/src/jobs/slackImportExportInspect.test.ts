import type { ExportZipContents } from "@reintersect/slack-export/testing";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, S3Service, Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3TestLayer } from "@reintersect/effect/test";
import { buildExportZip } from "@reintersect/slack-export/testing";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Cause, ConfigProvider, Effect, Layer, Option, Ref, Stream } from "effect";
import { SlackImportExportInspect } from "#jobs/slackImportExportInspect";
import { SlackImportSchedulingRecorder, SlackImportSchedulingTest } from "#slackImport/scheduling";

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
  createAllDbsLayer({ seed: true }),
  SlackImportSchedulingTest,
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
    const confirm = db.slackImport.update({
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
    createAllDbsLayer({ seed: true }),
    SlackImportSchedulingTest,
    BunFileSystem.layer,
    EncryptionLayer,
    SlackStub,
  ),
);

interface SeedOptions {
  readonly source: "oauth" | "export";
  readonly slackTeamId: string | null;
  readonly confirmed: boolean;
  readonly objectKey: string;
}

const seed = Effect.fn("test.seedInspect")(function* ({
  source,
  slackTeamId,
  confirmed,
  objectKey,
}: SeedOptions) {
  const db = yield* PrismaService;

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source,
      slackTeamId,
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

const inspect = SlackImportExportInspect.run({ partId: "part-1" }, Option.none());

describe("SlackImportExportInspect", () => {
  it.effect(
    "stores the manifest and schedules messages once circles and options are confirmed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* SlackImportSchedulingRecorder;

        yield* seed({
          source: "oauth",
          slackTeamId: "T1",
          confirmed: true,
          objectKey: "parts/t1.zip",
        });
        yield* inspect;

        const part = yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
        const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
        const channels = yield* db.slackImportChannel.findMany({
          where: { importId: IMPORT_ID },
          orderBy: { slackChannelId: "asc" },
        });

        expect(part).toMatchObject({
          status: "inspected",
          slackTeamId: "T1",
          channelCount: 2,
          dayFileCount: 2,
          newestMessageAt: new Date("2026-09-11T00:00:00.000Z"),
        });
        expect(
          Array.map(channels, ({ slackChannelId, name }) => ({ slackChannelId, name })),
        ).toEqual([
          { slackChannelId: "C1", name: "general" },
          { slackChannelId: "C2", name: "incident-db" },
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
        slackTeamId: null,
        confirmed: false,
        objectKey: "parts/shared.zip",
      });
      yield* inspect;

      const channels = yield* db.slackImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { slackChannelId: "asc" },
        select: { name: true, sharedWithTeamIds: true, reconnectAfterImport: true },
      });
      const people = yield* db.slackImportPerson.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { slackUserId: "asc" },
        select: { slackUserId: true, slackTeamId: true },
      });

      expect(channels).toEqual([
        { name: "general", sharedWithTeamIds: [], reconnectAfterImport: false },
        { name: "partner-launch", sharedWithTeamIds: ["TPARTNER"], reconnectAfterImport: true },
        { name: "ext-agency", sharedWithTeamIds: [], reconnectAfterImport: false },
      ]);
      expect(people).toEqual([
        { slackUserId: "U1", slackTeamId: "T1" },
        { slackUserId: "U9", slackTeamId: "TPARTNER" },
      ]);
      expect(
        yield* db.slackImportSharedTeam.findMany({
          where: { importId: IMPORT_ID },
          select: { slackTeamId: true, name: true, iconUrl: true },
        }),
      ).toEqual([{ slackTeamId: "TPARTNER", name: null, iconUrl: null }]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the part when the export belongs to another Slack workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seed({
        source: "oauth",
        slackTeamId: "T1",
        confirmed: true,
        objectKey: "parts/t2.zip",
      });
      yield* inspect;

      const part = yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const channels = yield* db.slackImportChannel.count({ where: { importId: IMPORT_ID } });

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "failed", failureCode: "exportWorkspaceMismatch" });
      expect(channels).toBe(0);
      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "export",
        failureCode: "exportInvalid",
        messagesStatus: "failed",
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("completes the snapshot of an export import and queues the circle proposal", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seed({
        source: "export",
        slackTeamId: null,
        confirmed: false,
        objectKey: "parts/t2.zip",
      });
      yield* inspect;

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        slackTeamId: "T2",
        snapshotStatus: "completed",
        proposalStatus: "queued",
        channelCount: 2,
      });
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "proposal", importId: IMPORT_ID, request: 0 },
        { job: "avatars", importId: IMPORT_ID },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks an unreadable part as an invalid export", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({
        source: "oauth",
        slackTeamId: "T1",
        confirmed: true,
        objectKey: "parts/bad.zip",
      });
      yield* inspect;

      const part = yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "failed", failureCode: "exportInvalid" });
      expect(imported).toMatchObject({ status: "failed", messagesStatus: "failed" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the import going when another part is still uploading", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({
        source: "oauth",
        slackTeamId: "T1",
        confirmed: true,
        objectKey: "parts/bad.zip",
      });
      yield* db.slackImportExportPart.create({
        data: {
          id: "part-2",
          importId: IMPORT_ID,
          objectKey: "parts/t1.zip",
          fileName: "export-2.zip",
          sizeBytes: 1,
        },
      });
      yield* inspect;

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ status: "active", messagesStatus: "idle" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks the part failed and settles the import when the job runs out of attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({
        source: "oauth",
        slackTeamId: "T1",
        confirmed: true,
        objectKey: "parts/t1.zip",
      });
      yield* SlackImportExportInspect.onFinalFailure?.({ partId: "part-1" }, Cause.die("boom")) ??
        Effect.void;

      const part = yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "failed", failureCode: "internal" });
      expect(imported).toMatchObject({ status: "failed", failedStage: "export" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules messages when the options were confirmed while the zip was read", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seed({
        source: "oauth",
        slackTeamId: "T1",
        confirmed: false,
        objectKey: CONFIRMING_KEY,
      });
      yield* inspect;

      const part = yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

      expect(part.status).toBe("inspected");
      expect(yield* Ref.get(recorder)).toEqual([{ job: "messages", partId: "part-1" }]);
    }).pipe(Effect.provide(confirmingLayer)),
  );

  it.effect.each(["queued", "running", "failed"] as const)(
    "does not schedule messages while the circles track is %s",
    (circlesStatus) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* SlackImportSchedulingRecorder;

        yield* seed({
          source: "oauth",
          slackTeamId: "T1",
          confirmed: true,
          objectKey: "parts/t1.zip",
        });
        yield* db.slackImport.update({ where: { id: IMPORT_ID }, data: { circlesStatus } });
        yield* inspect;

        const part = yield* db.slackImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

        expect(part.status).toBe("inspected");
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules messages once circle creation completed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seed({
        source: "oauth",
        slackTeamId: "T1",
        confirmed: true,
        objectKey: "parts/t1.zip",
      });
      yield* db.slackImport.update({
        where: { id: IMPORT_ID },
        data: { circlesStatus: "completed" },
      });
      yield* inspect;

      expect(yield* Ref.get(recorder)).toEqual([{ job: "messages", partId: "part-1" }]);
    }).pipe(Effect.provide(testLayer)),
  );
});
