import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { archiveMessageId } from "@reintersect/chat-import/ids";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import {
  MeilisearchTestLayer,
  PosthogTest,
  RedisTestLayer,
  S3TestLayer,
} from "@reintersect/effect/test";
import { directMessageId } from "@reintersect/slack-export";
import { buildExportZip, type ExportZipDayFile } from "@reintersect/slack-export/testing";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  PgliteTestService,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Cause, Context, Effect, Exit, Layer, Option, Ref, Stream } from "effect";
import { SlackCircleOwnerMissingError } from "#chatImport/createCirclesOwner";
import { ChatImportSchedulerLive } from "#chatImport/scheduler";
import {
  ChatImportScheduling,
  ChatImportSchedulingRecorder,
  ChatImportSchedulingTest,
} from "#chatImport/scheduling";
import { AddJobError } from "#exports/errors/index";
import { ChatImportCreateCircles } from "#jobs/chatImportCreateCircles";
import { ChatImportMessages } from "#jobs/chatImportMessages";
import { MarketingScheduling } from "#services/marketingScheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/index";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "slack-import-messages";

const ts = (iso: string) => `${Date.parse(iso) / 1000}.000100`;

const PARENT_TS = ts("2026-07-01T09:00:00.000Z");

const PART_ONE_DAYS: ReadonlyArray<ExportZipDayFile> = [
  {
    folder: "general",
    date: "2026-09-11",
    messages: [
      {
        type: "message",
        user: "U1",
        text: "Deploy is done",
        ts: ts("2026-09-11T10:00:00.000Z"),
        files: [
          {
            id: "F1",
            name: "graph.png",
            mimetype: "image/png",
            size: 2048,
            url_private_download: "https://files.slack.test/F1",
            permalink: "https://acme.slack.test/files/F1",
          },
          { id: "F2", name: "gone.txt", mode: "tombstone" },
        ],
      },
      {
        type: "message",
        user: "U2",
        text: "Following up on the July thread",
        ts: ts("2026-09-11T11:00:00.000Z"),
        thread_ts: PARENT_TS,
      },
      { type: "message", bot_id: "B1", text: "Build passed", ts: ts("2026-09-11T12:00:00.000Z") },
    ],
  },
  {
    folder: "general",
    date: "2026-08-13",
    messages: [
      {
        type: "message",
        user: "U3",
        text: "First day in the window",
        ts: ts("2026-08-13T00:00:00.000Z"),
        user_profile: { display_name: "Linus", real_name: "Linus T" },
      },
    ],
  },
  {
    folder: "general",
    date: "2026-08-12",
    messages: [
      { type: "message", user: "U1", text: "Too old", ts: ts("2026-08-12T23:59:59.000Z") },
    ],
  },
  {
    folder: "general",
    date: "2026-07-01",
    messages: [
      {
        type: "message",
        user: "U1",
        text: "Is the database healthy?",
        ts: PARENT_TS,
        thread_ts: PARENT_TS,
        reply_count: 1,
      },
    ],
  },
  {
    folder: "random",
    date: "2026-09-10",
    messages: [{ type: "message", user: "U1", text: "Lunch?", ts: ts("2026-09-10T12:00:00.000Z") }],
  },
];

const DM_ID = "D0123456789";

const DM_DAYS: ReadonlyArray<ExportZipDayFile> = [
  {
    folder: DM_ID,
    date: "2026-09-11",
    messages: [
      { type: "message", user: "U1", text: "Are you around?", ts: ts("2026-09-11T08:00:00.000Z") },
      {
        type: "message",
        user: "U2",
        text: "Yes",
        ts: ts("2026-09-11T08:01:00.000Z"),
        reactions: [{ name: "+1", count: 1, users: ["U1"] }],
      },
    ],
  },
  {
    folder: DM_ID,
    date: "2026-08-01",
    messages: [
      { type: "message", user: "U1", text: "Too old", ts: ts("2026-08-01T08:00:00.000Z") },
    ],
  },
];

const PART_TWO_DAYS: ReadonlyArray<ExportZipDayFile> = [
  {
    folder: "general",
    date: "2026-09-11",
    messages: [
      {
        type: "message",
        user: "U2",
        text: "From part two :partyparrot:",
        ts: ts("2026-09-11T15:00:00.000Z"),
      },
    ],
  },
];

class DeletedObjects extends Context.Tag("test/DeletedObjects")<
  DeletedObjects,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const objectStore = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Service;
    const deleted = yield* DeletedObjects;

    const channels = [
      { id: "C1", name: "general", is_general: true },
      { id: "C2", name: "random" },
    ];
    const zips = new Map([
      [
        "parts/1.zip",
        yield* buildExportZip({
          channels,
          dms: [{ id: DM_ID, members: ["U1", "U2"], created: 1_700_000_000 }],
          mpims: [{ id: "G1", name: "mpdm-a--b--c-1", members: ["U1", "U2", "U3"] }],
          dayFiles: [...PART_ONE_DAYS, ...DM_DAYS],
        }),
      ],
      ["parts/2.zip", yield* buildExportZip({ channels, dayFiles: PART_TWO_DAYS })],
    ]);

    return S3Service.make({
      ...s3,
      streamObject: ({ key }) => Stream.make(zips.get(key) ?? new Uint8Array()),
      deleteAgentAttachment: (key) => Ref.update(deleted, Array.append(key)),
    });
  }),
).pipe(
  Layer.provideMerge(Layer.effect(DeletedObjects, Ref.make<ReadonlyArray<string>>([]))),
  Layer.provide(S3TestLayer),
);

const testLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  objectStore,
  BunFileSystem.layer,
);

const liveSchedulingLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  Layer.provideMerge(ChatImportSchedulerLive, BackgroundJobsTestLayer),
  objectStore,
  BunFileSystem.layer,
  MeilisearchTestLayer,
  RedisTestLayer,
  Layer.succeed(MarketingScheduling, { scheduleActivation: () => Effect.void }),
);

const scheduledMessageKeys = Effect.flatMap(
  BackgroundJobsTest,
  (jobs) => jobs.getScheduledJobs,
).pipe(
  Effect.map(
    Array.filterMap(({ jobId, idempotencyKey }) =>
      jobId === "chat-import-messages" ? Option.fromNullable(idempotencyKey) : Option.none(),
    ),
  ),
);

interface SeedOptions {
  readonly tokenEnvelope: string | null;
  readonly secondPart: boolean;
  readonly keepExport?: boolean;
}

const seed = Effect.fn("test.seedMessages")(function* ({
  tokenEnvelope,
  secondPart,
  keepExport = false,
}: SeedOptions) {
  const db = yield* PrismaService;

  const partData = (id: string, objectKey: string) => ({
    id,
    objectKey,
    fileName: `${id}.zip`,
    sizeBytes: 1,
    status: "inspected" as const,
    newestMessageAt: new Date("2026-09-11T00:00:00.000Z"),
    uploadedAt: new Date("2026-09-20T00:00:00.000Z"),
  });

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      windowDays: 30,
      keepExport,
      messagesStatus: "queued",
      circlesConfirmedAt: new Date("2026-09-20T00:00:00.000Z"),
      optionsConfirmedAt: new Date("2026-09-20T00:00:00.000Z"),
      private: { create: { tokenEnvelope } },
      groups: {
        create: {
          id: "group-general",
          name: "General",
          emoji: "💬",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      },
      exportParts: {
        create: [
          partData("part-1", "parts/1.zip"),
          ...(secondPart ? [partData("part-2", "parts/2.zip")] : []),
        ],
      },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: [
      { importId: IMPORT_ID, sourceChannelId: "C1", name: "general", groupId: "group-general" },
      { importId: IMPORT_ID, sourceChannelId: "C2", name: "random", decision: "skip" },
    ],
  });
  yield* db.chatImportPerson.createMany({
    data: [
      {
        importId: IMPORT_ID,
        sourceUserId: "U1",
        displayName: "Bruno",
        matchedMemberId: BRUNO_MEMBER_ID,
        inviteDecision: "existing",
      },
      { importId: IMPORT_ID, sourceUserId: "U2", displayName: "Grace", inviteDecision: "invite" },
    ],
  });
});

const runPart = (partId: string) => ChatImportMessages.run({ partId }, Option.none());

const messageId = (iso: string) =>
  archiveMessageId({ importId: IMPORT_ID, sourceChannelId: "C1", sourceMessageId: ts(iso) });

const failArchiveInsertsWhere = (condition: string) =>
  Effect.flatMap(PgliteTestService, ({ pglite }) =>
    Effect.promise(() =>
      pglite.exec(`
        CREATE FUNCTION fail_archive_insert() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'simulated archive write failure'; END;
        $$ LANGUAGE plpgsql;
        CREATE TRIGGER fail_archive_insert BEFORE INSERT ON "ChatArchiveMessage"
        FOR EACH ROW WHEN (${condition}) EXECUTE FUNCTION fail_archive_insert();
      `),
    ),
  );

const allowArchiveInserts = Effect.flatMap(PgliteTestService, ({ pglite }) =>
  Effect.promise(() =>
    pglite.exec(`
      DROP TRIGGER fail_archive_insert ON "ChatArchiveMessage";
      DROP FUNCTION fail_archive_insert();
    `),
  ),
);

const archivedIn = (sourceChannelId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatArchiveMessage.count({ where: { importId: IMPORT_ID, sourceChannelId } }),
  );

const setCirclesStatus = (circlesStatus: "queued" | "running" | "completed" | "failed") =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImport.update({ where: { id: IMPORT_ID }, data: { circlesStatus } }),
  );

describe("ChatImportMessages", () => {
  it.effect("imports the window, pulls in missing thread parents and hands off once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;
      const deleted = yield* DeletedObjects;
      const posthog = yield* PosthogTest;

      yield* seed({ tokenEnvelope: "envelope", secondPart: false });
      yield* runPart("part-1");

      const messages = yield* db.chatArchiveMessage.findMany({
        where: { importId: IMPORT_ID },
        include: { author: { select: { sourceUserId: true, isPlaceholder: true } } },
        orderBy: { createdAt: "asc" },
      });
      const files = yield* db.chatImportFile.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceFileId: "asc" },
      });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_messages_completed",
      );

      expect(
        Array.map(messages, ({ id, kind, outsideWindow, teamId, author }) => ({
          id,
          kind,
          outsideWindow,
          teamId,
          author: author?.sourceUserId ?? null,
          placeholder: author?.isPlaceholder ?? null,
        })),
      ).toEqual([
        {
          id: messageId("2026-07-01T09:00:00.000Z"),
          kind: "threadParent",
          outsideWindow: true,
          teamId: BRUNO_TEAM_ID,
          author: "U1",
          placeholder: false,
        },
        {
          id: messageId("2026-08-13T00:00:00.000Z"),
          kind: "message",
          outsideWindow: false,
          teamId: BRUNO_TEAM_ID,
          author: "U3",
          placeholder: true,
        },
        {
          id: messageId("2026-09-11T10:00:00.000Z"),
          kind: "message",
          outsideWindow: false,
          teamId: BRUNO_TEAM_ID,
          author: "U1",
          placeholder: false,
        },
        {
          id: messageId("2026-09-11T11:00:00.000Z"),
          kind: "threadReply",
          outsideWindow: false,
          teamId: BRUNO_TEAM_ID,
          author: "U2",
          placeholder: false,
        },
      ]);
      expect(
        Array.map(files, ({ sourceFileId, status, skipReason, priority, firstMessageId }) => ({
          sourceFileId,
          status,
          skipReason,
          priority,
          firstMessageId,
        })),
      ).toEqual([
        {
          sourceFileId: "F1",
          status: "pending",
          skipReason: null,
          priority: 1,
          firstMessageId: messageId("2026-09-11T10:00:00.000Z"),
        },
        {
          sourceFileId: "F2",
          status: "skipped",
          skipReason: "tombstone",
          priority: 1,
          firstMessageId: messageId("2026-09-11T10:00:00.000Z"),
        },
      ]);
      expect(imported).toMatchObject({
        windowStartAt: new Date("2026-08-13T00:00:00.000Z"),
        windowEndAt: new Date("2026-09-13T00:00:00.000Z"),
        messagesImported: 4,
        threadsImported: 1,
        repliesImported: 1,
        filesTotal: 2,
        filesSkipped: 1,
        messagesStatus: "completed",
        filesStatus: "running",
      });
      expect(part.status).toBe("imported");
      expect(part.objectDeletedAt).not.toBeNull();
      expect(yield* Ref.get(deleted)).toEqual(["parts/1.zip"]);
      expect(events.map(({ properties }) => properties)).toMatchObject([
        {
          history_mode: "archive",
          import_id: IMPORT_ID,
          circles: 1,
          messages: 4,
          threads: 1,
          window_days: 30,
          channels_failed: 0,
        },
      ]);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "materializeDms", importId: IMPORT_ID },
        { job: "scopeEmoji", importId: IMPORT_ID },
        { job: "indexArchive", importId: IMPORT_ID },
        { job: "files", importId: IMPORT_ID, seq: 0, delayMs: 0 },
        {
          job: "finalize",
          importId: IMPORT_ID,
          reason: "completed",
          restartKey: "archive-messages",
        },
      ]);
      expect(
        yield* db.chatImportDirectMessage.findMany({
          where: { importId: IMPORT_ID },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            sourceDmId: true,
            fromSourceUserId: true,
            toSourceUserId: true,
            plainText: true,
            reactions: true,
            materializedMessageId: true,
          },
        }),
      ).toEqual([
        {
          id: directMessageId({
            importId: IMPORT_ID,
            sourceDmId: DM_ID,
            ts: ts("2026-09-11T08:00:00.000Z"),
          }),
          sourceDmId: DM_ID,
          fromSourceUserId: "U1",
          toSourceUserId: "U2",
          plainText: "Are you around?",
          reactions: [],
          materializedMessageId: null,
        },
        {
          id: directMessageId({
            importId: IMPORT_ID,
            sourceDmId: DM_ID,
            ts: ts("2026-09-11T08:01:00.000Z"),
          }),
          sourceDmId: DM_ID,
          fromSourceUserId: "U2",
          toSourceUserId: "U1",
          plainText: "Yes",
          reactions: [{ name: "+1", unicode: "👍", count: 1, sourceUserIds: ["U1"] }],
          materializedMessageId: null,
        },
      ]);

      yield* db.chatImportExportPart.update({
        where: { id: "part-1" },
        data: { status: "inspected" },
      });
      yield* runPart("part-1");

      const rerun = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(yield* db.chatArchiveMessage.count({ where: { importId: IMPORT_ID } })).toBe(4);
      expect(yield* db.chatImportFile.count({ where: { importId: IMPORT_ID } })).toBe(2);
      expect(yield* db.chatImportDirectMessage.count({ where: { importId: IMPORT_ID } })).toBe(2);
      expect(rerun).toMatchObject({ messagesImported: 4, threadsImported: 1, filesTotal: 2 });
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "materializeDms", importId: IMPORT_ID },
        { job: "scopeEmoji", importId: IMPORT_ID },
        { job: "indexArchive", importId: IMPORT_ID },
        { job: "files", importId: IMPORT_ID, seq: 0, delayMs: 0 },
        {
          job: "finalize",
          importId: IMPORT_ID,
          reason: "completed",
          restartKey: "archive-messages",
        },
        {
          job: "finalize",
          importId: IMPORT_ID,
          reason: "completed",
          restartKey: "archive-messages",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reconciles drifted totals before the follow-ups and reports them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* seed({ tokenEnvelope: null, secondPart: false });
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { messagesImported: 99, threadsImported: 7, repliesImported: 5, filesTotal: 40 },
      });
      yield* runPart("part-1");

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const events = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "import_messages_completed",
      );

      expect(imported).toMatchObject({
        messagesImported: 4,
        threadsImported: 1,
        repliesImported: 1,
        filesTotal: 2,
        filesSkipped: 1,
      });
      expect(events.map(({ properties }) => properties)).toMatchObject([
        {
          history_mode: "archive",
          import_id: IMPORT_ID,
          messages: 4,
          threads: 1,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits for every part before completing the messages track", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({ tokenEnvelope: null, secondPart: true });
      yield* runPart("part-1");

      const afterFirst = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(afterFirst.messagesStatus).toBe("running");
      expect(yield* Ref.get(recorder)).toEqual([]);

      yield* runPart("part-2");

      const afterSecond = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(afterSecond).toMatchObject({
        messagesImported: 5,
        messagesStatus: "completed",
        filesStatus: "skipped",
      });
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "materializeDms", importId: IMPORT_ID },
        { job: "scopeEmoji", importId: IMPORT_ID },
        { job: "indexArchive", importId: IMPORT_ID },
        { job: "finalize", importId: IMPORT_ID, reason: "completed" },
        {
          job: "finalize",
          importId: IMPORT_ID,
          reason: "completed",
          restartKey: "archive-messages",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the export object when the import keeps the export", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const deleted = yield* DeletedObjects;

      yield* seed({ tokenEnvelope: null, secondPart: false, keepExport: true });
      yield* runPart("part-1");

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

      expect(part.status).toBe("imported");
      expect(part.objectDeletedAt).toBeNull();
      expect(yield* Ref.get(deleted)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the import once every part has failed and none imported", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const failPart = (partId: string) =>
        ChatImportMessages.onFinalFailure?.({ partId }, Cause.die("boom")) ?? Effect.void;

      yield* seed({ tokenEnvelope: null, secondPart: true });
      yield* failPart("part-1");

      const afterFirst = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(afterFirst).toMatchObject({ status: "active", messagesStatus: "queued" });

      yield* failPart("part-2");

      const afterSecond = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const parts = yield* db.chatImportExportPart.findMany({
        where: { importId: IMPORT_ID },
        select: { status: true, failureCode: true },
      });

      expect(parts).toEqual([
        { status: "failed", failureCode: "internal" },
        { status: "failed", failureCode: "internal" },
      ]);
      expect(afterSecond).toMatchObject({
        status: "failed",
        failedStage: "export",
        failureCode: "internal",
        messagesStatus: "failed",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits for the extras track before importing, then links custom emoji", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({ tokenEnvelope: null, secondPart: true });
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { extrasStatus: "running" } });
      yield* runPart("part-2");

      const waiting = yield* db.chatImportExportPart.findUniqueOrThrow({
        where: { id: "part-2" },
      });

      expect(waiting.status).toBe("inspected");
      expect(yield* db.chatArchiveMessage.count({ where: { importId: IMPORT_ID } })).toBe(0);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "messages", partId: "part-2", delayMs: 60_000 },
      ]);

      yield* db.customEmoji.create({
        data: {
          id: "emoji-parrot",
          organizationId: REINTERSECT_ORG_ID,
          name: "partyparrot",
          activeName: "partyparrot",
          image: "customEmoji/emoji-parrot/parrot.gif",
        },
      });
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { extrasStatus: "failed" } });
      yield* runPart("part-2");

      const message = yield* db.chatArchiveMessage.findUniqueOrThrow({
        where: { id: messageId("2026-09-11T15:00:00.000Z") },
      });
      const content = JSON.stringify(message.content);

      expect(content).toContain('"customEmoji"');
      expect(content).toContain('"emoji-parrot"');
      expect(yield* Ref.get(recorder)).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect.each(["queued", "running"] as const)(
    "waits while circle creation is %s",
    (circlesStatus) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* ChatImportSchedulingRecorder;

        yield* seed({ tokenEnvelope: null, secondPart: false });
        yield* setCirclesStatus(circlesStatus);
        yield* runPart("part-1");

        const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

        expect(part.status).toBe("inspected");
        expect(yield* db.chatArchiveMessage.count({ where: { importId: IMPORT_ID } })).toBe(0);
        expect(yield* Ref.get(recorder)).toEqual([
          { job: "messages", partId: "part-1", delayMs: 60_000 },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stops when circle creation failed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed({ tokenEnvelope: null, secondPart: false });
      yield* setCirclesStatus("failed");
      yield* runPart("part-1");

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });

      expect(part.status).toBe("inspected");
      expect(yield* db.chatArchiveMessage.count({ where: { importId: IMPORT_ID } })).toBe(0);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("imports once circle creation completed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({ tokenEnvelope: null, secondPart: false });
      yield* setCirclesStatus("completed");
      yield* runPart("part-1");

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ messagesImported: 4, messagesStatus: "completed" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("starts importing once a failed circle creation is retried and completes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({ tokenEnvelope: null, secondPart: false });
      yield* setCirclesStatus("running");
      yield* runPart("part-1");
      yield* ChatImportCreateCircles.onFinalFailure?.(
        { importId: IMPORT_ID },
        Cause.fail(new SlackCircleOwnerMissingError({ importId: IMPORT_ID })),
      ) ?? Effect.void;
      yield* runPart("part-1");

      const consumed = ["part-1", ...(yield* scheduledMessageKeys)];

      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: {
          status: "active",
          activeOrganizationId: REINTERSECT_ORG_ID,
          failedStage: null,
          failureCode: null,
          circlesStatus: "queued",
        },
      });
      yield* ChatImportCreateCircles.run({ importId: IMPORT_ID }, Option.none());

      const resumed = Array.drop(yield* scheduledMessageKeys, consumed.length - 1);

      expect(consumed).toEqual(["part-1", "part-1-wait-0"]);
      expect(resumed).toEqual([`part-1-circles-${Date.parse("2026-09-20T00:00:00.000Z")}`]);
      expect(consumed).not.toContain(resumed[0]);

      yield* runPart("part-1");

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part.status).toBe("imported");
      expect(imported).toMatchObject({
        status: "active",
        circlesStatus: "completed",
        messagesStatus: "completed",
        messagesImported: 4,
      });
    }).pipe(Effect.provide(liveSchedulingLayer)),
  );

  it.effect("resumes a part after the last fully written channel", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({ tokenEnvelope: null, secondPart: false });
      yield* db.chatImportChannel.update({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: "C2" } },
        data: { decision: "keep", groupId: "group-general" },
      });
      yield* failArchiveInsertsWhere(`NEW."sourceChannelId" = 'C2'`);

      const failed = yield* Effect.exit(runPart("part-1"));
      const interrupted = yield* db.chatImportExportPart.findUniqueOrThrow({
        where: { id: "part-1" },
      });

      expect(Exit.isFailure(failed)).toBe(true);
      expect(interrupted).toMatchObject({ status: "importing", channelCursor: "general" });
      expect(yield* archivedIn("C1")).toBe(4);
      expect(yield* archivedIn("C2")).toBe(0);

      yield* allowArchiveInserts;
      yield* db.chatArchiveMessage.deleteMany({
        where: { importId: IMPORT_ID, sourceChannelId: "C1" },
      });
      yield* runPart("part-1");

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "imported", channelCursor: null });
      expect(yield* archivedIn("C1")).toBe(0);
      expect(yield* archivedIn("C2")).toBe(1);
      expect(imported).toMatchObject({ messagesImported: 1, messagesStatus: "completed" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("counts every archived row once when a channel retries after a committed batch", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({ tokenEnvelope: null, secondPart: false });
      yield* failArchiveInsertsWhere(`NEW."sourceMessageId" = '${PARENT_TS}'`);

      const failed = yield* Effect.exit(runPart("part-1"));
      const partial = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const interrupted = yield* db.chatImportExportPart.findUniqueOrThrow({
        where: { id: "part-1" },
      });

      expect(Exit.isFailure(failed)).toBe(true);
      expect(interrupted.channelCursor).toBeNull();
      expect(partial).toMatchObject({
        messagesImported: 3,
        threadsImported: 0,
        repliesImported: 1,
        filesTotal: 2,
        filesSkipped: 1,
      });

      yield* allowArchiveInserts;
      yield* runPart("part-1");

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const channel = yield* db.chatImportChannel.findUniqueOrThrow({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: "C1" } },
      });

      expect(imported).toMatchObject({
        messagesImported: 4,
        threadsImported: 1,
        repliesImported: 1,
        filesTotal: 2,
        filesSkipped: 1,
        messagesStatus: "completed",
      });
      expect(channel.messagesImported).toBe(4);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("re-runs follow-ups that failed part way and completes the track once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const scheduling = yield* ChatImportScheduling;
      const recorder = yield* ChatImportSchedulingRecorder;
      const posthog = yield* PosthogTest;

      const completedEvents = posthog.getCapturedEvents.pipe(
        Effect.map(Array.filter(({ event }) => event === "import_messages_completed")),
      );

      yield* seed({ tokenEnvelope: "envelope", secondPart: false });

      const failed = yield* runPart("part-1").pipe(
        Effect.provideService(ChatImportScheduling, {
          ...scheduling,
          indexArchive: () =>
            Effect.fail(
              new AddJobError({ jobId: "index-chat-archive", originalError: Option.none() }),
            ),
        }),
        Effect.exit,
      );
      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const stalled = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(Exit.isFailure(failed)).toBe(true);
      expect(part.status).toBe("imported");
      expect(stalled).toMatchObject({
        messagesStatus: "running",
        filesStatus: "idle",
        followUpsScheduledAt: null,
      });
      expect(yield* completedEvents).toEqual([]);

      yield* runPart("part-1");

      const settled = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const followUps = [
        { job: "materializeDms", importId: IMPORT_ID },
        { job: "scopeEmoji", importId: IMPORT_ID },
        { job: "indexArchive", importId: IMPORT_ID },
        { job: "files", importId: IMPORT_ID, seq: 0, delayMs: 0 },
        {
          job: "finalize",
          importId: IMPORT_ID,
          reason: "completed",
          restartKey: "archive-messages",
        },
      ];

      expect(settled).toMatchObject({ messagesStatus: "completed", filesStatus: "running" });
      expect(settled.followUpsScheduledAt).not.toBeNull();
      expect(yield* Ref.get(recorder)).toEqual([...followUps.slice(0, 2), ...followUps]);
      expect(yield* completedEvents).toHaveLength(1);

      yield* runPart("part-1");

      expect(yield* Ref.get(recorder)).toEqual([
        ...followUps.slice(0, 2),
        ...followUps,
        {
          job: "finalize",
          importId: IMPORT_ID,
          reason: "completed",
          restartKey: "archive-messages",
        },
      ]);
      expect(yield* completedEvents).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );
});
