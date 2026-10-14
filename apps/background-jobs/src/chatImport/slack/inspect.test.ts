import type { ExportZipContents } from "@reintersect/slack-export/testing";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it, vi } from "@effect/vitest";
import { buildFeatures } from "@reintersect/chat-import/grouping";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, S3Service, Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3TestLayer } from "@reintersect/effect/test";
import { buildExportZip } from "@reintersect/slack-export/testing";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, Stream } from "effect";
import { historyModeLayer } from "#chatImport/chatMode";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";
import { runExportInspect } from "#chatImport/slack/inspect";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "chat-import-inspect-activity";

const CHANNEL_COUNT = 905;

const channelIndexes = Array.makeBy(CHANNEL_COUNT, (index) => index);

const sourceChannelId = (index: number) => `C${index.toString().padStart(4, "0")}`;

const dayDates = (index: number) => Array.take(["2026-09-10", "2026-09-11"], index % 3);

const exportContents: ExportZipContents = {
  channels: Array.map(channelIndexes, (index) => ({
    id: sourceChannelId(index),
    name: `channel-${index}`,
    members: ["U1"],
  })),
  users: [
    {
      id: "U1",
      team_id: "T1",
      name: "ada",
      real_name: "Ada",
      profile: { email: "ada@acme.test", display_name: "Ada" },
    },
  ],
  dayFiles: Array.flatMap(channelIndexes, (index) =>
    Array.map(dayDates(index), (date) => ({ folder: `channel-${index}`, date, messages: [] })),
  ),
};

const objectStore = (contents: ExportZipContents) =>
  Layer.effect(
    S3Service,
    Effect.gen(function* () {
      const s3 = yield* S3Service;

      const bytes = yield* buildExportZip(contents);

      return S3Service.make({ ...s3, streamObject: () => Stream.make(bytes) });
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

const layerFor = (contents: ExportZipContents) =>
  Layer.mergeAll(
    MemorySchedulingNoop,
    createAllDbsLayer({ seed: true }),
    historyModeLayer("archive"),
    ChatImportSchedulingTest,
    objectStore(contents),
    BunFileSystem.layer,
    EncryptionLayer,
    Layer.succeed(Slack, Slack.make(makeSlackStub())),
  );

const testLayer = layerFor(exportContents);

const tsAt = (iso: string) => (Date.parse(iso) / 1000).toFixed(6);

const sentry = (iso: string) => ({
  type: "message",
  subtype: "bot_message",
  ts: tsAt(iso),
  bot_id: "BSENTRY",
  bot_profile: { name: "Sentry" },
  text: "Error spike",
});

const said = (user: string, iso: string, extra: object = {}) => ({
  type: "message",
  ts: tsAt(iso),
  user,
  text: "hello",
  ...extra,
});

const evidenceContents: ExportZipContents = {
  channels: [
    { id: "C1", name: "alerts", members: ["U1"] },
    { id: "C2", name: "team", members: ["U1", "U2", "BDEPLOY"] },
    { id: "C3", name: "dormant", members: ["U1"] },
  ],
  users: [
    { id: "U1", team_id: "T1", name: "ada", profile: { display_name: "Ada" } },
    { id: "U2", team_id: "T1", name: "grace", profile: { display_name: "Grace" } },
    { id: "BDEPLOY", team_id: "T1", name: "deploys", is_bot: true, profile: {} },
  ],
  dayFiles: [
    { folder: "alerts", date: "2026-09-08", messages: [said("U1", "2026-09-08T09:00:00Z")] },
    ...Array.map(["2026-09-09", "2026-09-10", "2026-09-11"], (date) => ({
      folder: "alerts",
      date,
      messages: [sentry(`${date}T08:00:00Z`), sentry(`${date}T09:00:00Z`)],
    })),
    {
      folder: "team",
      date: "2026-09-11",
      messages: [
        said("U1", "2026-09-11T08:00:00Z"),
        said("U2", "2026-09-11T09:00:00Z"),
        said("U1", "2026-09-11T10:00:00Z"),
        said("U2", "2026-09-11T10:30:00Z", { subtype: "channel_join" }),
        said("BDEPLOY", "2026-09-11T11:00:00Z"),
      ],
    },
  ],
};

const rosterContents: ExportZipContents = {
  channels: [
    { id: "C1", name: "listed", members: ["U1"] },
    { id: "C2", name: "vacated", members: [] },
    { id: "C3", name: "unlisted" },
  ],
  users: [{ id: "U1", team_id: "T1", name: "ada", profile: { display_name: "Ada" } }],
  dayFiles: Array.map(["listed", "vacated", "unlisted"], (folder) => ({
    folder,
    date: "2026-09-11",
    messages: [said("U1", "2026-09-11T08:00:00Z")],
  })),
};

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      sourceWorkspaceId: "T1",
      snapshotStatus: "completed",
      exportParts: {
        create: {
          id: "part-1",
          objectKey: "parts/activity.zip",
          fileName: "export.zip",
          sizeBytes: 1,
          status: "uploaded",
        },
      },
    },
  });
});

describe("runExportInspect", () => {
  it.effect("stores the activity of 905 channels in one statement", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;

      const executeRaw = vi.spyOn(db, "$executeRaw");
      const updateMany = vi.spyOn(db.chatImportChannel, "updateMany");

      yield* runExportInspect("part-1");

      const activityStatements = Array.filter(
        executeRaw.mock.calls,
        ([query]) => "sql" in query && query.sql.includes('"activeDaysInWindow"'),
      );
      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        select: { sourceChannelId: true, activeDaysInWindow: true, newestMessageAt: true },
        orderBy: { sourceChannelId: "asc" },
      });

      const evidenceStatements = Array.filter(
        executeRaw.mock.calls,
        ([query]) => "sql" in query && query.sql.includes('"sampledMessageCount"'),
      );

      expect(activityStatements).toHaveLength(1);
      expect(evidenceStatements).toHaveLength(1);
      expect(updateMany).not.toHaveBeenCalled();
      expect(channels).toHaveLength(CHANNEL_COUNT);
      expect(Array.every(channels, ({ activeDaysInWindow }) => activeDaysInWindow !== null)).toBe(
        true,
      );
      expect(Array.take(channels, 3)).toEqual([
        { sourceChannelId: "C0000", activeDaysInWindow: 0, newestMessageAt: null },
        {
          sourceChannelId: "C0001",
          activeDaysInWindow: 1,
          newestMessageAt: new Date("2026-09-10T00:00:00.000Z"),
        },
        {
          sourceChannelId: "C0002",
          activeDaysInWindow: 2,
          newestMessageAt: new Date("2026-09-11T00:00:00.000Z"),
        },
      ]);
      expect(channels[CHANNEL_COUNT - 1]).toEqual({
        sourceChannelId: "C0904",
        activeDaysInWindow: 1,
        newestMessageAt: new Date("2026-09-10T00:00:00.000Z"),
      });

      executeRaw.mockRestore();
      updateMany.mockRestore();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("samples the newest day files in the window for authorship evidence", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* runExportInspect("part-1");

      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
      });
      const windowStart = new Date("2026-06-14T00:00:00.000Z");

      expect(channels[0]).toMatchObject({
        sourceChannelId: "C1",
        activeDaysInWindow: 4,
        recentMessageCount: 6,
        sampledMessageCount: 6,
        botMessageCount: 6,
        humanAuthorCount: 0,
        botNames: ["Sentry"],
        newestMessageAt: new Date("2026-09-11T09:00:00.000Z"),
        activityCoveredSince: windowStart,
        membersUnknown: false,
      });
      expect(channels[1]).toMatchObject({
        sourceChannelId: "C2",
        sampledMessageCount: 4,
        botMessageCount: 1,
        humanAuthorCount: 2,
        botNames: [],
        newestMessageAt: new Date("2026-09-11T11:00:00.000Z"),
        activityCoveredSince: windowStart,
      });
      expect(channels[2]).toMatchObject({
        sourceChannelId: "C3",
        activeDaysInWindow: 0,
        recentMessageCount: 0,
        sampledMessageCount: 0,
        newestMessageAt: null,
        activityCoveredSince: windowStart,
      });
    }).pipe(Effect.provide(layerFor(evidenceContents))),
  );

  it.effect("never calls a channel empty when the export lists no members for it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* runExportInspect("part-1");

      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
      });
      const { features } = buildFeatures({
        providerLabel: "Slack",
        channels: Array.map(channels, (channel) => ({
          ...channel,
          sourceCreatedAtMs: null,
          newestMessageAtMs: channel.newestMessageAt?.getTime() ?? null,
          activityCoveredSinceMs: channel.activityCoveredSince?.getTime() ?? null,
        })),
        people: [{ sourceUserId: "U1", isBot: false, isDeleted: false }],
        nowMs: Date.parse("2026-09-12T00:00:00.000Z"),
        windowDays: 90,
      });

      expect(
        Array.map(channels, ({ name, memberCount, membersUnknown }) => ({
          name,
          memberCount,
          membersUnknown,
        })),
      ).toEqual([
        { name: "listed", memberCount: 1, membersUnknown: false },
        { name: "vacated", memberCount: 0, membersUnknown: false },
        { name: "unlisted", memberCount: null, membersUnknown: true },
      ]);
      expect(Array.map(features, ({ role, skipReason }) => [role, skipReason])).toEqual([
        ["graph", Option.none()],
        ["skip", Option.some("empty")],
        ["graph", Option.none()],
      ]);
    }).pipe(Effect.provide(layerFor(rosterContents))),
  );
});
