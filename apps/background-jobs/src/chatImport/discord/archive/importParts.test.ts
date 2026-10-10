import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { buildDceExportZip } from "@reintersect/discord-export/testing";
import { S3Service } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref, Stream } from "effect";
import { runDiscordArchiveImport } from "#chatImport/discord/archive/importParts";
import {
  ARCHIVE_EXPORT,
  ARCHIVE_IDS,
  ARCHIVE_PEOPLE,
  LOG_URL,
  REPORT_PATH,
} from "#chatImport/discord/archive/testFixtures";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "discord-archive-history";

const { ada, grace } = ARCHIVE_PEOPLE;

const objectStore = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Service;

    const zip = yield* buildDceExportZip(ARCHIVE_EXPORT);

    return S3Service.make({
      ...s3,
      streamObject: ({ key }) =>
        Stream.make(key === "parts/full.zip" ? zip : new TextEncoder().encode("nope")),
    });
  }),
).pipe(Layer.provide(S3TestLayer));

const testLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  objectStore,
  BunFileSystem.layer,
);

const seed = Effect.fn("test.seedDiscordHistory")(function* (objectKey: string) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source: "export",
      sourceWorkspaceId: ARCHIVE_IDS.guild,
      windowDays: 30,
      messagesStatus: "queued",
      circlesConfirmedAt: new Date("2026-09-20T00:00:00.000Z"),
      optionsConfirmedAt: new Date("2026-09-20T00:00:00.000Z"),
      groups: {
        create: {
          id: "group-acme",
          name: "Acme",
          emoji: "💬",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      },
      exportParts: {
        create: {
          id: "part-1",
          objectKey,
          fileName: "part-1.zip",
          sizeBytes: 1,
          status: "inspected",
          newestMessageAt: new Date("2026-09-11T10:00:00.000Z"),
          uploadedAt: new Date("2026-09-20T00:00:00.000Z"),
        },
      },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: [
      {
        importId: IMPORT_ID,
        sourceChannelId: ARCHIVE_IDS.general,
        name: "general",
        groupId: "group-acme",
      },
      {
        importId: IMPORT_ID,
        sourceChannelId: ARCHIVE_IDS.help,
        name: "help",
        kind: "forum",
        groupId: "group-acme",
      },
    ],
  });
  yield* db.chatImportPerson.createMany({
    data: [
      {
        importId: IMPORT_ID,
        sourceUserId: ada.id,
        displayName: "Ada",
        matchedMemberId: BRUNO_MEMBER_ID,
        inviteDecision: "existing",
      },
      { importId: IMPORT_ID, sourceUserId: grace.id, displayName: "Grace" },
    ],
  });
});

describe("runDiscordArchiveImport", () => {
  it.effect("writes channel messages, threads and forum posts with archive media refs", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed("parts/full.zip");
      yield* runDiscordArchiveImport({ importId: IMPORT_ID });

      const messages = yield* db.chatArchiveMessage.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { createdAt: "asc" },
      });
      const files = yield* db.chatImportFile.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceFileId: "asc" },
      });
      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(
        Array.map(messages, (message) => ({
          provider: message.provider,
          sourceChannelId: message.sourceChannelId,
          sourceMessageId: message.sourceMessageId,
          sourceThreadId: message.sourceThreadId,
          threadTitle: message.threadTitle,
          kind: message.kind,
          replyCount: message.replyCount,
          teamId: message.teamId,
        })),
      ).toEqual([
        {
          provider: "discord",
          sourceChannelId: ARCHIVE_IDS.help,
          sourceMessageId: ARCHIVE_IDS.forumPost,
          sourceThreadId: ARCHIVE_IDS.forumPost,
          threadTitle: "How do I deploy?",
          kind: "threadParent",
          replyCount: 1,
          teamId: BRUNO_TEAM_ID,
        },
        {
          provider: "discord",
          sourceChannelId: ARCHIVE_IDS.help,
          sourceMessageId: ARCHIVE_IDS.forumReply,
          sourceThreadId: ARCHIVE_IDS.forumPost,
          threadTitle: null,
          kind: "threadReply",
          replyCount: 0,
          teamId: BRUNO_TEAM_ID,
        },
        {
          provider: "discord",
          sourceChannelId: ARCHIVE_IDS.general,
          sourceMessageId: ARCHIVE_IDS.deployThread,
          sourceThreadId: ARCHIVE_IDS.deployThread,
          threadTitle: "Deploy plan",
          kind: "threadParent",
          replyCount: 1,
          teamId: BRUNO_TEAM_ID,
        },
        {
          provider: "discord",
          sourceChannelId: ARCHIVE_IDS.general,
          sourceMessageId: ARCHIVE_IDS.deployReply,
          sourceThreadId: ARCHIVE_IDS.deployThread,
          threadTitle: null,
          kind: "threadReply",
          replyCount: 0,
          teamId: BRUNO_TEAM_ID,
        },
        {
          provider: "discord",
          sourceChannelId: ARCHIVE_IDS.general,
          sourceMessageId: ARCHIVE_IDS.greeting,
          sourceThreadId: null,
          threadTitle: null,
          kind: "message",
          replyCount: 0,
          teamId: BRUNO_TEAM_ID,
        },
        {
          provider: "discord",
          sourceChannelId: ARCHIVE_IDS.general,
          sourceMessageId: ARCHIVE_IDS.report,
          sourceThreadId: null,
          threadTitle: null,
          kind: "message",
          replyCount: 0,
          teamId: BRUNO_TEAM_ID,
        },
      ]);
      expect(
        Array.map(files, ({ sourceFileId, mode, downloadUrl, status }) => ({
          sourceFileId,
          mode,
          downloadUrl,
          status,
        })),
      ).toEqual([
        { sourceFileId: ARCHIVE_IDS.logFile, mode: null, downloadUrl: LOG_URL, status: "pending" },
        {
          sourceFileId: ARCHIVE_IDS.reportFile,
          mode: "archive",
          downloadUrl: `archive:part-1/${REPORT_PATH}`,
          status: "pending",
        },
      ]);
      expect(part).toMatchObject({
        status: "imported",
        channelCursor: null,
        objectDeletedAt: null,
      });
      expect(imported).toMatchObject({
        messagesStatus: "completed",
        messagesImported: 6,
        threadsImported: 2,
        repliesImported: 2,
        filesTotal: 2,
        historyChannelsTotal: 2,
        historyChannelsDone: 2,
        windowStartAt: new Date("2026-08-13T00:00:00.000Z"),
      });
      expect(yield* Ref.get(recorder)).toContainEqual({
        job: "indexArchive",
        importId: IMPORT_ID,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the parts and the import when the stored export cannot be read", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("parts/gone.zip");
      yield* runDiscordArchiveImport({ importId: IMPORT_ID });

      const part = yield* db.chatImportExportPart.findUniqueOrThrow({ where: { id: "part-1" } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(part).toMatchObject({ status: "failed", failureCode: "exportInvalid" });
      expect(imported).toMatchObject({ status: "failed", failedStage: "export" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes after the last channel a previous run finished", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("parts/full.zip");
      yield* db.chatImportExportPart.update({
        where: { id: "part-1" },
        data: { status: "importing", channelCursor: ARCHIVE_IDS.general },
      });
      yield* runDiscordArchiveImport({ importId: IMPORT_ID });

      const channels = yield* db.chatArchiveMessage.findMany({
        where: { importId: IMPORT_ID },
        distinct: ["sourceChannelId"],
        select: { sourceChannelId: true },
      });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(channels).toEqual([{ sourceChannelId: ARCHIVE_IDS.help }]);
      expect(imported).toMatchObject({ historyChannelsTotal: 2, historyChannelsDone: 2 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("only completes the track when every part is already imported", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("parts/full.zip");
      yield* runDiscordArchiveImport({ importId: IMPORT_ID });

      const before = yield* db.chatArchiveMessage.count({ where: { importId: IMPORT_ID } });

      yield* runDiscordArchiveImport({ importId: IMPORT_ID });

      const after = yield* db.chatArchiveMessage.count({ where: { importId: IMPORT_ID } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(after).toBe(before);
      expect(imported).toMatchObject({ messagesStatus: "completed", messagesImported: before });
    }).pipe(Effect.provide(testLayer)),
  );
});
