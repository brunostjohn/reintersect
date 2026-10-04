import type { SlackPrivateFile } from "@reintersect/effect/services";
import { Readable } from "node:stream";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SlackApiError,
  SlackHttpStatusCause,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest, S3Test, S3TestLayer } from "@reintersect/effect/test";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import {
  Array,
  Cause,
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Logger,
  Match,
  Option,
  Redacted,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { SlackImportFiles } from "#jobs/slackImportFiles";
import { SearchSyncScheduler } from "#services/searchSync";
import { SlackImportSchedulingRecorder, SlackImportSchedulingTest } from "#slackImport/scheduling";

const IMPORT_ID = "slack-import-files";
const NOW = Date.parse("2026-09-24T12:00:00.000Z");
const PERMALINK = "https://acme.slack.test/files/F-old";

class DownloadCalls extends Context.Tag("test/DownloadCalls")<
  DownloadCalls,
  Ref.Ref<ReadonlyArray<string>>
>() {}

class SearchCalls extends Context.Tag("test/SearchCalls")<
  SearchCalls,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const downloaded = (bytes: number): SlackPrivateFile => ({
  contentType: "image/png",
  contentLength: Option.some(bytes),
  body: Stream.make(new Uint8Array(bytes)),
});

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const joinAdvancing = <A, E>(fiber: Fiber.RuntimeFiber<A, E>) =>
  Fiber.join(fiber).pipe(
    Effect.raceFirst(
      TestClock.adjust("1 second").pipe(Effect.zipRight(Effect.yieldNow()), Effect.forever),
    ),
  );

const downloadFailure = (url: string) =>
  Match.value(url).pipe(
    Match.when(
      (value) => value.endsWith("F-missing"),
      () => new SlackPlatformCause({ code: "file_not_found" }),
    ),
    Match.when(
      (value) => value.endsWith("F-forbidden"),
      () => new SlackPlatformCause({ code: "forbidden" }),
    ),
    Match.orElse(() => new SlackHttpStatusCause({ status: 503 })),
  );

const slackLayer = (download: (url: string) => ReturnType<Slack["downloadPrivateFile"]>) =>
  Layer.effect(
    Slack,
    Effect.gen(function* () {
      const calls = yield* DownloadCalls;

      return Slack.make({
        ...makeSlackStub(),
        authorizeUrl: () => "",
        exchangeCode: unexpected,
        revokeToken: unexpected,
        teamInfo: unexpected,
        listConversations: () => Stream.dieMessage("Unexpected Slack call"),
        listConversationMembers: unexpected,
        listUsers: () => Stream.dieMessage("Unexpected Slack call"),
        listEmoji: unexpected,
        listBookmarks: unexpected,
        searchMessages: unexpected,
        listPins: unexpected,
        postMessage: unexpected,
        downloadPrivateFile: ({ url }) =>
          Ref.update(calls, Array.append(url)).pipe(Effect.zipRight(download(url))),
        downloadImage: unexpected,
      });
    }),
  ).pipe(Layer.provideMerge(Layer.effect(DownloadCalls, Ref.make<ReadonlyArray<string>>([]))));

const searchSyncLayer = Layer.effect(
  SearchSyncScheduler,
  Effect.gen(function* () {
    const calls = yield* SearchCalls;
    const record = (call: string) => Ref.update(calls, Array.append(call));

    return {
      scheduleAgentConversationMessagesSync: (conversationId) => record(`agent:${conversationId}`),
      schedulePostSync: (postId) => record(`post:${postId}`),
      schedulePostDecisionSync: (postId) => record(`decision:${postId}`),
      scheduleMemorySync: (memoryId) => record(`memory:${memoryId}`),
      scheduleAssetSync: (fileUploadId) => record(`asset:${fileUploadId}`),
      scheduleCallTranscriptSync: () => Effect.void,
      scheduleLinkSync: () => Effect.void,
    };
  }),
).pipe(Layer.provideMerge(Layer.effect(SearchCalls, Ref.make<ReadonlyArray<string>>([]))));

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = (download: Parameters<typeof slackLayer>[0]) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    EncryptionLayer,
    SlackImportSchedulingTest,
    S3TestLayer,
    BunFileSystem.layer,
    searchSyncLayer,
    slackLayer(download),
  );

interface QueuedFile {
  readonly slackFileId: string;
  readonly messageId: string;
  readonly messageAt: string;
  readonly priority?: number;
  readonly sizeBytes?: number;
  readonly permalink?: string;
  readonly nextAttemptAt?: Date;
  readonly attempts?: number;
  readonly status?: "pending" | "uploaded";
}

const seed = Effect.fn("test.seedFiles")(function* (
  files: ReadonlyArray<QueuedFile>,
  filesBytes = 0,
) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  yield* TestClock.setTime(NOW);

  const tokenEnvelope = yield* encryption.encryptSlackImportToken({
    importId: IMPORT_ID,
    token: Redacted.make("xoxp-files"),
  });

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source: "export",
      messagesStatus: "completed",
      filesStatus: "running",
      filesTotal: files.length,
      filesBytes,
      filesNextRunAt: new Date(NOW),
      private: { create: { tokenEnvelope } },
    },
  });
  yield* db.slackArchiveMessage.createMany({
    data: Array.map(Array.dedupe(Array.map(files, (file) => file.messageId)), (id) => ({
      id,
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      teamId: BRUNO_TEAM_ID,
      slackChannelId: "C1",
      slackChannelName: "general",
      ts: id,
      kind: "message" as const,
      plainText: "Attached",
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    })),
  });
  yield* db.slackImportFile.createMany({
    data: Array.map(files, (file) => ({
      importId: IMPORT_ID,
      slackFileId: file.slackFileId,
      name: `${file.slackFileId}.png`,
      mimetype: "image/png",
      sizeBytes: file.sizeBytes ?? 5,
      urlPrivateDownload: `https://files.slack.test/${file.slackFileId}`,
      permalink: file.permalink ?? null,
      firstMessageId: file.messageId,
      messageAt: new Date(file.messageAt),
      priority: file.priority ?? 1,
      status: file.status ?? "pending",
      attempts: file.attempts ?? 0,
      nextAttemptAt: file.nextAttemptAt ?? null,
    })),
  });
  yield* db.slackArchiveMessageFile.createMany({
    data: Array.map(files, (file) => ({
      messageId: file.messageId,
      importId: IMPORT_ID,
      slackFileId: file.slackFileId,
      position: 0,
      name: `${file.slackFileId}.png`,
      mimetype: "image/png",
      sizeBytes: file.sizeBytes ?? 5,
      status: file.status ?? "pending",
    })),
  });
});

const seedPromotedPost = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: BRUNO_MEMBER_ID },
    create: { id: BRUNO_MEMBER_ID, kind: "member", memberId: BRUNO_MEMBER_ID },
    update: {},
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: "slack-thread-post",
      title: textDocument("Slack thread"),
      content: documentNode([
        paragraphNode([textNode("Is the database healthy?")]),
        paragraphNode([textNode("F-old.png", [{ type: "link", attrs: { href: PERMALINK } }])]),
      ]),
      teamId: BRUNO_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
    },
  });
  yield* db.slackArchiveMessage.update({
    where: { id: "msg-old" },
    data: { postId: "slack-thread-post" },
  });
});

const runFiles = (seq: number) => SlackImportFiles.run({ importId: IMPORT_ID, seq }, Option.none());

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

const exhaustFiles = (seq: number, logs: CapturedLog[]) =>
  (
    SlackImportFiles.onFinalFailure?.({ importId: IMPORT_ID, seq }, Cause.die("boom")) ??
    Effect.void
  ).pipe(Effect.provide(captureLogs(logs)), Effect.exit);

const loadFile = (slackFileId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.slackImportFile.findUniqueOrThrow({
      where: { importId_slackFileId: { importId: IMPORT_ID, slackFileId } },
    }),
  );

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } }),
);

const TWO_FILES: ReadonlyArray<QueuedFile> = [
  { slackFileId: "F-new", messageId: "msg-new", messageAt: "2026-09-11T00:00:00.000Z" },
  {
    slackFileId: "F-old",
    messageId: "msg-old",
    messageAt: "2026-09-01T00:00:00.000Z",
    priority: 0,
    permalink: PERMALINK,
  },
];

describe("SlackImportFiles", () => {
  it.effect("downloads promoted-thread files first, patches the post and paces the next run", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;
      const s3 = yield* S3Test;
      const searchCalls = yield* SearchCalls;

      yield* seed(TWO_FILES);
      yield* seedPromotedPost;
      yield* runFiles(0);

      const file = yield* loadFile("F-old");
      const upload = yield* db.fileUpload.findUniqueOrThrow({
        where: { id: file.fileUploadId ?? "" },
      });
      const archiveFile = yield* db.slackArchiveMessageFile.findFirstOrThrow({
        where: { importId: IMPORT_ID, slackFileId: "F-old" },
      });
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: "slack-thread-post" },
      });
      const imported = yield* loadImport;
      const [scheduled] = yield* Ref.get(recorder);

      expect(file.status).toBe("uploaded");
      expect(upload).toMatchObject({
        status: "Uploaded",
        bucket: "aphrodite",
        objectUrl: `${REINTERSECT_ORG_ID}/files/${upload.id}`,
        uploadLocation: "Post",
        locationId: "slack-thread-post",
        memberId: BRUNO_MEMBER_ID,
        fileSize: 5,
      });
      expect(archiveFile).toMatchObject({ status: "uploaded", fileUploadId: upload.id });
      expect(post.content.content?.[1]).toEqual({
        type: "image",
        attrs: { id: upload.id, src: upload.id, title: "F-old.png", alt: "F-old.png" },
      });
      expect(imported).toMatchObject({ filesDownloaded: 1, filesBytes: 5 });
      expect(imported.filesEstimatedEndAt?.getTime()).toBe(NOW + 10_000);
      const uploads = yield* s3.getUploadedFiles;

      expect(uploads.map(({ key, bucket }) => ({ key, bucket }))).toEqual([
        { key: upload.objectUrl, bucket: "aphrodite" },
      ]);
      expect(uploads[0]?.file).toBeInstanceOf(Readable);
      expect(uploads[0]?.contentLength).toBe(5);
      expect(yield* Ref.get(searchCalls)).toEqual(["post:slack-thread-post", `asset:${upload.id}`]);
      expect(scheduled).toMatchObject({ job: "files", importId: IMPORT_ID, seq: 1 });
      expect(scheduled?.job === "files" && scheduled.delayMs).toBeGreaterThanOrEqual(7000);
      expect(scheduled?.job === "files" && scheduled.delayMs).toBeLessThanOrEqual(13_000);

      yield* runFiles(1);

      expect(yield* Ref.get(recorder)).toHaveLength(2);
      expect((yield* loadFile("F-new")).status).toBe("uploaded");
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(downloaded(5))))),
  );

  it.effect("patches every promoted message that shares a downloaded file", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const searchCalls = yield* SearchCalls;

      const linkParagraph = paragraphNode([
        textNode("F-old.png", [{ type: "link", attrs: { href: PERMALINK } }]),
      ]);
      const sharedMessage = (id: string, kind: "threadParent" | "threadReply") => ({
        id,
        organizationId: REINTERSECT_ORG_ID,
        importId: IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        slackChannelId: "C1",
        slackChannelName: "general",
        ts: id,
        kind,
        plainText: "Shared",
        createdAt: new Date("2026-09-02T00:00:00.000Z"),
      });

      yield* seed([
        {
          slackFileId: "F-old",
          messageId: "msg-old",
          messageAt: "2026-09-01T00:00:00.000Z",
          permalink: PERMALINK,
        },
      ]);
      yield* db.actor.upsert({
        where: { id: BRUNO_MEMBER_ID },
        create: { id: BRUNO_MEMBER_ID, kind: "member", memberId: BRUNO_MEMBER_ID },
        update: {},
      });
      yield* db.teamMessageBoardPost.create({
        data: {
          id: "shared-post",
          title: textDocument("Slack thread"),
          content: documentNode([paragraphNode([textNode("Look at this")]), linkParagraph]),
          teamId: BRUNO_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
        },
      });
      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: "shared-comment",
          postId: "shared-post",
          authorId: BRUNO_MEMBER_ID,
          content: documentNode([paragraphNode([textNode("Same file")]), linkParagraph]),
        },
      });
      yield* db.slackArchiveMessage.createMany({
        data: [
          { ...sharedMessage("msg-post", "threadParent"), postId: "shared-post" },
          { ...sharedMessage("msg-reply", "threadReply"), commentId: "shared-comment" },
        ],
      });
      yield* db.slackArchiveMessageFile.createMany({
        data: Array.map(["msg-post", "msg-reply"], (messageId) => ({
          messageId,
          importId: IMPORT_ID,
          slackFileId: "F-old",
          position: 0,
          name: "F-old.png",
          mimetype: "image/png",
          sizeBytes: 5,
          status: "pending" as const,
        })),
      });
      yield* runFiles(0);

      const file = yield* loadFile("F-old");
      const upload = yield* db.fileUpload.findUniqueOrThrow({
        where: { id: file.fileUploadId ?? "" },
      });
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: "shared-post" },
      });
      const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: "shared-comment" },
      });
      const archiveFiles = yield* db.slackArchiveMessageFile.findMany({
        where: { importId: IMPORT_ID, slackFileId: "F-old" },
        select: { status: true, fileUploadId: true },
      });
      const image = {
        type: "image",
        attrs: { id: upload.id, src: upload.id, title: "F-old.png", alt: "F-old.png" },
      };

      expect(post.content.content?.[1]).toEqual(image);
      expect(comment.content.content?.[1]).toEqual(image);
      expect(upload).toMatchObject({ uploadLocation: "Post", locationId: "shared-post" });
      expect(archiveFiles).toEqual([
        { status: "uploaded", fileUploadId: upload.id },
        { status: "uploaded", fileUploadId: upload.id },
        { status: "uploaded", fileUploadId: upload.id },
      ]);
      expect(yield* Ref.get(searchCalls)).toEqual(["post:shared-post", `asset:${upload.id}`]);
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(downloaded(5))))),
  );

  it.effect("re-arms the chain when Slack rate limits a download", () =>
    Effect.gen(function* () {
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seed(TWO_FILES.slice(0, 1));
      yield* runFiles(0);

      expect(yield* loadFile("F-new")).toMatchObject({ status: "pending", attempts: 0 });
      expect((yield* loadImport).rateLimitedUntil?.getTime()).toBe(NOW + 120_000);

      yield* runFiles(1);

      expect(yield* Ref.get(recorder)).toEqual([
        { job: "files", importId: IMPORT_ID, seq: 1, delayMs: 120_000 },
        { job: "files", importId: IMPORT_ID, seq: 2, delayMs: 120_000 },
      ]);
    }).pipe(
      Effect.provide(
        testLayer(() =>
          Effect.fail(
            new SlackRateLimitedError({ operation: "fileDownload", retryAfterMs: 120_000 }),
          ),
        ),
      ),
    ),
  );

  it.effect("pauses the trickle when Slack revoked the token", () =>
    Effect.gen(function* () {
      const recorder = yield* SlackImportSchedulingRecorder;
      const posthog = yield* PosthogTest;

      yield* seed(TWO_FILES.slice(0, 1));
      yield* runFiles(0);

      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_failed",
      );

      expect(yield* loadImport).toMatchObject({
        status: "failed",
        filesStatus: "failed",
        failedStage: "files",
        failureCode: "slackAuthRevoked",
      });
      expect((yield* loadFile("F-new")).status).toBe("pending");
      expect(events).toHaveLength(1);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(
      Effect.provide(
        testLayer(() =>
          Effect.fail(
            new SlackTokenInvalidError({ operation: "fileDownload", code: "invalid_auth" }),
          ),
        ),
      ),
    ),
  );

  it.effect("skips missing and forbidden files and charges transient failures", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls = yield* DownloadCalls;

      yield* seed([
        { slackFileId: "F-missing", messageId: "msg-1", messageAt: "2026-09-03T00:00:00.000Z" },
        { slackFileId: "F-forbidden", messageId: "msg-2", messageAt: "2026-09-02T00:00:00.000Z" },
        { slackFileId: "F-flaky", messageId: "msg-3", messageAt: "2026-09-01T00:00:00.000Z" },
      ]);
      yield* runFiles(0);
      yield* runFiles(1);

      yield* joinAdvancing(yield* Effect.fork(runFiles(2)));

      expect(yield* loadFile("F-missing")).toMatchObject({
        status: "skipped",
        skipReason: "notFound",
      });
      expect(yield* loadFile("F-forbidden")).toMatchObject({
        status: "skipped",
        skipReason: "forbidden",
      });
      const flaky = yield* loadFile("F-flaky");

      expect(flaky).toMatchObject({
        status: "pending",
        attempts: 1,
        lastErrorCode: "slack_unavailable",
      });
      expect(flaky.nextAttemptAt?.getTime()).toBeGreaterThanOrEqual(NOW + 60_000);
      expect(Array.filter(yield* Ref.get(calls), (url) => url.endsWith("F-flaky"))).toHaveLength(3);

      yield* db.slackImportFile.updateMany({
        where: { importId: IMPORT_ID, slackFileId: "F-flaky" },
        data: { attempts: 2, nextAttemptAt: null },
      });

      yield* joinAdvancing(yield* Effect.fork(runFiles(3)));

      expect((yield* loadFile("F-flaky")).status).toBe("failed");
      expect(yield* loadImport).toMatchObject({ filesSkipped: 2, filesFailed: 1 });
    }).pipe(
      Effect.provide(
        testLayer((url) =>
          Effect.fail(
            new SlackApiError({ operation: "fileDownload", cause: downloadFailure(url) }),
          ),
        ),
      ),
    ),
  );

  it.effect("skips a file that would exceed the workspace quota", () =>
    Effect.gen(function* () {
      const recorder = yield* SlackImportSchedulingRecorder;
      const calls = yield* DownloadCalls;

      yield* seed(TWO_FILES.slice(0, 1), 5 * 1024 * 1024 * 1024 - 2);
      yield* runFiles(0);

      expect(yield* loadFile("F-new")).toMatchObject({
        status: "skipped",
        skipReason: "quotaExceeded",
      });
      expect(yield* Ref.get(calls)).toEqual([]);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "files", importId: IMPORT_ID, seq: 1, delayMs: 0 },
      ]);
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(downloaded(5))))),
  );

  it.effect("waits for backed-off files, then completes once and hands off to finalize", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;
      const posthog = yield* PosthogTest;

      yield* seed([
        {
          slackFileId: "F-later",
          messageId: "msg-1",
          messageAt: "2026-09-01T00:00:00.000Z",
          attempts: 1,
          nextAttemptAt: new Date(NOW + 300_000),
        },
      ]);
      yield* runFiles(0);

      expect(yield* Ref.get(recorder)).toEqual([
        { job: "files", importId: IMPORT_ID, seq: 1, delayMs: 300_000 },
      ]);

      yield* db.slackImportFile.updateMany({
        where: { importId: IMPORT_ID },
        data: { status: "uploaded" },
      });
      yield* runFiles(1);
      yield* runFiles(2);

      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_files_completed",
      );

      expect((yield* loadImport).filesStatus).toBe("completed");
      expect(events).toHaveLength(1);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "files", importId: IMPORT_ID, seq: 1, delayMs: 300_000 },
        { job: "finalize", importId: IMPORT_ID, reason: "completed" },
      ]);
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(downloaded(5))))),
  );

  it.effect("records the next run time when the first run advances the chain", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seed(TWO_FILES.slice(0, 1));
      yield* db.slackImport.update({ where: { id: IMPORT_ID }, data: { filesNextRunAt: null } });
      yield* runFiles(0);

      expect((yield* loadFile("F-new")).status).toBe("uploaded");
      expect((yield* loadImport).filesNextRunAt).not.toBeNull();
      expect(yield* Ref.get(recorder)).toMatchObject([
        { job: "files", importId: IMPORT_ID, seq: 1 },
      ]);
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(downloaded(5))))),
  );

  it.effect("completes a chain that started without files on its first run", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seed([]);
      yield* db.slackImport.update({ where: { id: IMPORT_ID }, data: { filesNextRunAt: null } });
      yield* runFiles(0);

      expect((yield* loadImport).filesStatus).toBe("completed");
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "finalize", importId: IMPORT_ID, reason: "completed" },
      ]);
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(downloaded(5))))),
  );

  it.effect("leaves abandoned downloads for the stall sweep after the final attempt", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      const logs: CapturedLog[] = [];

      yield* seed(TWO_FILES);
      yield* db.slackImportFile.updateMany({
        where: { importId: IMPORT_ID },
        data: { status: "downloading" },
      });

      expect(yield* exhaustFiles(3, logs)).toStrictEqual(Exit.void);
      expect(logs).toEqual([
        { level: "WARN", message: [expect.any(String), { importId: IMPORT_ID, seq: 3 }] },
      ]);
      expect(yield* loadImport).toMatchObject({
        status: "active",
        filesStatus: "running",
        failedStage: null,
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(downloaded(5))))),
  );

  it.effect("settles the files track when the final attempt stopped after the last file", () =>
    Effect.gen(function* () {
      const recorder = yield* SlackImportSchedulingRecorder;
      const posthog = yield* PosthogTest;

      const logs: CapturedLog[] = [];

      yield* seed([
        {
          slackFileId: "F-done",
          messageId: "msg-1",
          messageAt: "2026-09-01T00:00:00.000Z",
          status: "uploaded",
        },
      ]);

      expect(yield* exhaustFiles(4, logs)).toStrictEqual(Exit.void);

      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_files_completed",
      );

      expect(logs).toEqual([
        { level: "WARN", message: [expect.any(String), { importId: IMPORT_ID, seq: 4 }] },
      ]);
      expect((yield* loadImport).filesStatus).toBe("completed");
      expect(events).toHaveLength(1);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "finalize", importId: IMPORT_ID, reason: "completed" },
      ]);
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(downloaded(5))))),
  );
});
