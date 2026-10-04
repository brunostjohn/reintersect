import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Layer, Logger, Ref, TestClock } from "effect";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { IndexChatArchive, indexChatArchive } from "./indexChatArchive";
import { indexChatImportConversations } from "./indexChatImportConversations";

const IMPORT_ID = "slack-import-search";
const PARENT_TS = "1785578400.000100";
const NOW = Date.parse("2026-09-24T12:00:00.000Z");

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  MeilisearchTestLayer,
  S3TestLayer,
  ChatImportSchedulingTest,
);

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

interface ArchiveRow {
  readonly id: string;
  readonly ts: string;
  readonly kind: "message" | "threadParent" | "threadReply" | "broadcast";
  readonly text: string;
  readonly sourceThreadId?: string;
}

const archiveRow = ({ id, ts, kind, text, sourceThreadId }: ArchiveRow) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  sourceChannelId: "C_ENG",
  provider: "slack" as const,
  sourceChannelName: "eng",
  sourceMessageId: ts,
  sourceThreadId: sourceThreadId ?? (kind === "threadParent" ? ts : null),
  kind,
  authorId: "person-kai",
  content: textDocument(text),
  plainText: text,
  createdAt: new Date(Number(ts) * 1000),
});

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "export",
    },
  });
  yield* db.chatImportPerson.create({
    data: {
      id: "person-kai",
      importId: IMPORT_ID,
      sourceUserId: "U_KAI",
      displayName: "Kai",
      avatarUrl: "https://cdn.test/kai.png",
    },
  });
});

const seedThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedImport;
  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveRow({ id: "sam_parent", ts: PARENT_TS, kind: "threadParent", text: "Deploy stuck" }),
      archiveRow({
        id: "sam_reply",
        ts: "1785578460.000200",
        kind: "threadReply",
        text: "Looking now",
        sourceThreadId: PARENT_TS,
      }),
      archiveRow({ id: "sam_message", ts: "1785578500.000300", kind: "message", text: "Lunch?" }),
    ],
  });
});

const seedMessages = (count: number) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatArchiveMessage.createMany({
      data: Array.makeBy(count, (index) =>
        archiveRow({
          id: `sam_${String(index).padStart(4, "0")}`,
          ts: `${1_785_578_400 + index}.000100`,
          kind: "message",
          text: `Message ${index}`,
        }),
      ),
    }),
  );

const createdAtOf = (index: number) => new Date((1_785_578_400 + index) * 1000);

const loadIndexState = Effect.flatMap(PrismaService, (db) =>
  db.chatImportPrivate.findUnique({
    where: { importId: IMPORT_ID },
    select: {
      archiveIndexAfterCreatedAt: true,
      archiveIndexAfterId: true,
      archiveIndexProgressAt: true,
      archiveIndexCompletedAt: true,
    },
  }),
);

const indexedIds = Effect.flatMap(
  MeilisearchTest,
  (meilisearch) => meilisearch.getImportedMessages,
).pipe(Effect.map(({ updated }) => Array.map(updated, ({ id }) => id)));

describe("indexChatArchive", () => {
  it.effect("indexes every archive row of an import and folds replies into the parent", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedThread;
      yield* indexChatArchive({ importId: IMPORT_ID });

      const { updated } = yield* meilisearch.getImportedMessages;

      expect(Array.map(updated, ({ id }) => id)).toEqual([
        "sam_parent",
        "sam_reply",
        "sam_message",
      ]);
      expect(updated[0]).toMatchObject({
        orgId: REINTERSECT_ORG_ID,
        teamId: BRUNO_TEAM_ID,
        provider: "slack",
        circle: BRUNO_TEAM_ID,
        authorName: "Kai",
        authorKind: "imported",
        authorAvatarUrl: "https://cdn.test/kai.png",
        threadText: "Kai: Deploy stuck\nKai: Looking now",
      });
      expect(updated[1]).not.toHaveProperty("threadText");
      expect(yield* meilisearch.getWaitedTaskUids).toHaveLength(1);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("folds replies into a parent whose starter is not the thread id", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const meilisearch = yield* MeilisearchTest;

      yield* seedImport;
      yield* db.chatArchiveMessage.createMany({
        data: [
          archiveRow({
            id: "sam_parent",
            ts: PARENT_TS,
            kind: "threadParent",
            text: "Deploy stuck",
            sourceThreadId: "T_THREAD",
          }),
          archiveRow({
            id: "sam_reply",
            ts: "1785578460.000200",
            kind: "threadReply",
            text: "Looking now",
            sourceThreadId: "T_THREAD",
          }),
        ],
      });
      yield* indexChatArchive({ importId: IMPORT_ID });

      const { updated } = yield* meilisearch.getImportedMessages;

      expect(updated[0]).toMatchObject({
        id: "sam_parent",
        threadText: "Kai: Deploy stuck\nKai: Looking now",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules the next slice when a page is full", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport;
      yield* seedMessages(251);
      yield* indexChatArchive({ importId: IMPORT_ID });

      expect((yield* meilisearch.getImportedMessages).updated).toHaveLength(250);
      expect(yield* Ref.get(recorder)).toEqual([
        {
          job: "indexArchive",
          importId: IMPORT_ID,
          afterCreatedAt: new Date((1_785_578_400 + 249) * 1000).toISOString(),
          afterId: "sam_0249",
        },
      ]);

      yield* indexChatArchive({
        importId: IMPORT_ID,
        afterCreatedAt: new Date((1_785_578_400 + 249) * 1000).toISOString(),
        afterId: "sam_0249",
      });

      expect(Array.map((yield* meilisearch.getImportedMessages).updated, ({ id }) => id)).toContain(
        "sam_0250",
      );
      expect(yield* Ref.get(recorder)).toHaveLength(1);
      expect(yield* loadIndexState).toMatchObject({
        archiveIndexAfterId: "sam_0250",
        archiveIndexCompletedAt: expect.any(Date),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records the cursor after each page so a restart can resume it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      yield* seedImport;
      yield* seedMessages(251);
      yield* indexChatArchive({ importId: IMPORT_ID });

      expect(yield* loadIndexState).toEqual({
        archiveIndexAfterCreatedAt: createdAtOf(249),
        archiveIndexAfterId: "sam_0249",
        archiveIndexProgressAt: new Date(NOW),
        archiveIndexCompletedAt: null,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("completes an empty archive on its first run", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* TestClock.setTime(NOW);
      yield* seedImport;
      yield* indexChatArchive({ importId: IMPORT_ID });

      expect(yield* loadIndexState).toEqual({
        archiveIndexAfterCreatedAt: null,
        archiveIndexAfterId: null,
        archiveIndexProgressAt: new Date(NOW),
        archiveIndexCompletedAt: new Date(NOW),
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing when the index already completed", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedThread;
      yield* indexChatArchive({ importId: IMPORT_ID });

      const completed = yield* loadIndexState;

      yield* TestClock.adjust("1 hour");
      yield* indexChatArchive({ importId: IMPORT_ID });

      expect(yield* indexedIds).toEqual(["sam_parent", "sam_reply", "sam_message"]);
      expect(yield* loadIndexState).toEqual(completed);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stops a slice whose cursor another run already moved past", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport;
      yield* seedMessages(600);
      yield* indexChatArchive({ importId: IMPORT_ID });
      yield* indexChatArchive({
        importId: IMPORT_ID,
        afterCreatedAt: createdAtOf(249).toISOString(),
        afterId: "sam_0249",
      });

      const advanced = yield* loadIndexState;

      yield* indexChatArchive({
        importId: IMPORT_ID,
        afterCreatedAt: createdAtOf(249).toISOString(),
        afterId: "sam_0249",
        restartKey: "sweep-1",
      });

      expect(advanced?.archiveIndexAfterId).toBe("sam_0499");
      expect(yield* loadIndexState).toEqual(advanced);
      expect(yield* indexedIds).toHaveLength(500);
      expect(yield* Ref.get(recorder)).toHaveLength(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes a restarted chain from the saved cursor and keeps its restart key", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport;
      yield* seedMessages(600);
      yield* indexChatArchive({ importId: IMPORT_ID });
      yield* Ref.set(recorder, []);
      yield* indexChatArchive({
        importId: IMPORT_ID,
        afterCreatedAt: createdAtOf(249).toISOString(),
        afterId: "sam_0249",
        restartKey: "sweep-1",
      });

      expect((yield* indexedIds).slice(250)).toEqual(
        Array.makeBy(250, (index) => `sam_${String(index + 250).padStart(4, "0")}`),
      );
      expect(yield* Ref.get(recorder)).toEqual([
        {
          job: "indexArchive",
          importId: IMPORT_ID,
          afterCreatedAt: createdAtOf(499).toISOString(),
          afterId: "sam_0499",
          restartKey: "sweep-1",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("links a promoted parent to its conversation when the conversation is indexed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const meilisearch = yield* MeilisearchTest;

      yield* seedThread;
      const actor = yield* db.actor.create({ data: { kind: "imported", displayName: "Kai" } });
      yield* db.teamMessageBoardPost.create({
        data: {
          id: "promoted-thread-aaaa1111",
          title: textDocument("Deploy stuck"),
          content: textDocument("Deploy stuck"),
          teamId: BRUNO_TEAM_ID,
          authorId: actor.id,
        },
      });
      yield* db.chatArchiveMessage.update({
        where: { id: "sam_parent" },
        data: { postId: "promoted-thread-aaaa1111" },
      });
      yield* indexChatImportConversations({ postIds: ["promoted-thread-aaaa1111"] });

      expect((yield* meilisearch.getImportedMessages).updated).toEqual([
        expect.objectContaining({
          id: "sam_parent",
          postId: "promoted-thread-aaaa1111",
          threadText: "Kai: Deploy stuck\nKai: Looking now",
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("only logs the import and cursor after the final attempt fails", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      const logs: CapturedLog[] = [];
      const payload = {
        importId: IMPORT_ID,
        afterCreatedAt: "2026-09-01T00:00:00.000Z",
        afterId: "sam_0249",
      };

      const exit = yield* Effect.exit(
        (IndexChatArchive.onFinalFailure?.(payload, Cause.die("boom")) ?? Effect.void).pipe(
          Effect.provide(captureLogs(logs)),
        ),
      );

      expect(exit).toStrictEqual(Exit.void);
      expect(logs).toEqual([
        {
          level: "WARN",
          message: [expect.any(String), { importId: IMPORT_ID, afterId: "sam_0249" }],
        },
      ]);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
