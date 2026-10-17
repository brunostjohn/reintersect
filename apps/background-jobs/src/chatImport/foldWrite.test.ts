import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  PgliteTestService,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, MutableRef, Option } from "effect";
import { vi } from "vitest";
import { runSlackChannelFold } from "#chatImport/fold";
import { planFold } from "#chatImport/foldPlan";
import { foldChannel, SlackChannelFoldConflict } from "#chatImport/foldWrite";
import { PERSON_SELECT } from "#chatImport/promotion";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";

const IMPORT_ID = "chat-import-fold-write";
const CHANNEL = "C_WAR";
const THREADS = 500;
const REPLIES_PER_THREAD = 10;
const FOLDED_COMMENTS = THREADS * (REPLIES_PER_THREAD + 1) - 1;
const FOLD_TRANSACTION_STATEMENT_BUDGET = 32;
const BASE_SECONDS = Date.UTC(2026, 2, 2, 9, 0) / 1000;

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

const tsAt = (offset: number) => `${BASE_SECONDS + offset}.000100`;

const readHead = Effect.flatMap(PrismaService, (db) =>
  db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID }, select: teamHeadSelect }),
).pipe(Effect.map(teamHead));

interface MessageSeed {
  readonly id: string;
  readonly offset: number;
  readonly kind: "message" | "threadParent" | "threadReply";
  readonly threadOffset: number | null;
  readonly authorId: string;
}

const archiveMessage = ({ id, offset, kind, threadOffset, authorId }: MessageSeed) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  sourceChannelId: CHANNEL,
  provider: "slack" as const,
  sourceChannelName: "war-room",
  sourceMessageId: tsAt(offset),
  sourceThreadId: Option.getOrNull(Option.map(Option.fromNullable(threadOffset), tsAt)),
  kind,
  authorId,
  content: textDocument(`Update ${id}`),
  plainText: `Update ${id}`,
  createdAt: new Date((BASE_SECONDS + offset) * 1000),
});

const threadMessages = (thread: number) => [
  archiveMessage({
    id: `top_${thread}`,
    offset: thread * 60,
    kind: "threadParent",
    threadOffset: thread * 60,
    authorId: "person-guest",
  }),
  ...Array.makeBy(REPLIES_PER_THREAD, (reply) =>
    archiveMessage({
      id: `reply_${thread}_${reply}`,
      offset: thread * 60 + reply + 1,
      kind: "threadReply",
      threadOffset: thread * 60,
      authorId: reply === 0 ? "person-bot" : "person-guest",
    }),
  ),
];

interface FileSeed {
  readonly messageId: string;
  readonly sourceFileId: string;
  readonly fileUploadId: string | null;
}

const seedFile = ({ messageId, sourceFileId, fileUploadId }: FileSeed) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const permalink = `https://acme.slack.com/files/U_KAI/${sourceFileId}/notes.txt`;
    const file = {
      importId: IMPORT_ID,
      sourceFileId,
      name: "notes.txt",
      mimetype: "text/plain",
      sizeBytes: 512,
      permalink,
      status: fileUploadId === null ? ("pending" as const) : ("uploaded" as const),
      fileUploadId,
    };

    yield* db.chatImportFile.create({
      data: { ...file, firstMessageId: messageId, messageAt: new Date(BASE_SECONDS * 1000) },
    });
    yield* db.chatArchiveMessageFile.create({ data: { ...file, messageId, position: 0 } });
  });

const seedUpload = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.create({
      data: {
        id,
        fileName: "notes.txt",
        mimeType: "text/plain",
        fileSize: 512,
        memberId: BRUNO_MEMBER_ID,
        bucket: "uploads",
        objectUrl: `uploads/${id}`,
        status: "Uploaded",
      },
    }),
  );

const seedChannel = (messages: ReadonlyArray<ReturnType<typeof archiveMessage>>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.chatImport.create({
      data: {
        id: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: REINTERSECT_ORG_ID,
        createdByMemberId: BRUNO_MEMBER_ID,
        provider: "slack",
        source: "export",
        windowEndAt: new Date("2026-09-13T00:00:00.000Z"),
        groups: {
          create: {
            id: "group-ops",
            name: "Operations",
            emoji: "🚨",
            position: 0,
            confirmed: true,
            teamId: BRUNO_TEAM_ID,
          },
        },
        channels: {
          create: {
            sourceChannelId: CHANNEL,
            name: "war-room",
            purpose: "Checkout outage",
            decision: "fold",
            groupId: "group-ops",
            isArchived: true,
          },
        },
      },
    });
    yield* db.chatImportPerson.createMany({
      data: [
        { id: "person-guest", importId: IMPORT_ID, sourceUserId: "U_KAI", displayName: "Kai" },
        {
          id: "person-bot",
          importId: IMPORT_ID,
          sourceUserId: "B_PD",
          displayName: "PagerDuty",
          isBot: true,
          isPlaceholder: true,
          inviteDecision: "excluded",
        },
      ],
    });
    yield* db.chatArchiveMessage.createMany({ data: [...messages] });
  });

const loadChannel = Effect.flatMap(PrismaService, (db) =>
  db.chatImportChannel.findUniqueOrThrow({
    where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: CHANNEL } },
  }),
);

const loadPlan = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.chatArchiveMessage.findMany({
    where: { importId: IMPORT_ID, sourceChannelId: CHANNEL },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      sourceMessageId: true,
      sourceThreadId: true,
      replyToSourceMessageId: true,
      kind: true,
      createdAt: true,
      author: { select: PERSON_SELECT },
    },
  });

  return Option.getOrThrow(
    planFold(
      Array.filterMap(rows, ({ author, ...row }) =>
        Option.map(Option.fromNullable(author), (person) => ({ ...row, author: person })),
      ),
    ),
  );
});

const foldDirectly = Effect.gen(function* () {
  const channel = yield* loadChannel;
  const plan = yield* loadPlan;

  return yield* foldChannel({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID, channel, plan });
});

const countConversations = Effect.gen(function* () {
  const db = yield* PrismaService;

  return {
    posts: yield* db.teamMessageBoardPost.count({}),
    comments: yield* db.teamMessageBoardPostComment.count({}),
    events: yield* db.teamMessageBoardPostEvent.count({}),
  };
});

const traceTransactions = Effect.gen(function* () {
  const { pglite } = yield* PgliteTestService;

  const transaction = pglite.transaction.bind(pglite);
  const traced = MutableRef.make(Array.empty<ReadonlyArray<string>>());

  yield* Effect.sync(() =>
    vi.spyOn(pglite, "transaction").mockImplementation((callback) => {
      const statements = MutableRef.make(Array.empty<string>());

      return transaction((tx) =>
        callback({
          ...tx,
          query: (sql, params, options) => {
            MutableRef.update(statements, Array.append(sql));
            return tx.query(sql, params, options);
          },
        }),
      ).finally(() => MutableRef.update(traced, Array.append(MutableRef.get(statements))));
    }),
  );

  return () => MutableRef.get(traced);
});

const landBeforeNextTransaction = (statement: string) =>
  Effect.gen(function* () {
    const { pglite } = yield* PgliteTestService;

    const query = pglite.query.bind(pglite);
    const transaction = pglite.transaction.bind(pglite);
    const filesRead = MutableRef.make(false);
    const landed = MutableRef.make(false);

    yield* Effect.sync(() => {
      vi.spyOn(pglite, "query").mockImplementation((sql, params, options) => {
        MutableRef.set(
          filesRead,
          MutableRef.get(filesRead) || sql.includes('"ChatArchiveMessageFile"'),
        );
        return query(sql, params, options);
      });
      vi.spyOn(pglite, "transaction").mockImplementation(async (callback) => {
        if (MutableRef.get(filesRead) && !MutableRef.get(landed)) {
          MutableRef.set(landed, true);
          await query(statement);
        }

        return transaction(callback);
      });
    });

    return () => MutableRef.get(landed);
  });

const isFoldTransaction = (statements: ReadonlyArray<string>) =>
  Array.some(statements, (sql) => sql.includes('FROM "ChatImportChannel"'));

const SMALL_CHANNEL = [
  archiveMessage({
    id: "kickoff",
    offset: 0,
    kind: "threadParent",
    threadOffset: 0,
    authorId: "person-guest",
  }),
  archiveMessage({
    id: "kickoff_reply",
    offset: 30,
    kind: "threadReply",
    threadOffset: 0,
    authorId: "person-guest",
  }),
  archiveMessage({
    id: "alert",
    offset: 60,
    kind: "message",
    threadOffset: null,
    authorId: "person-bot",
  }),
];

describe("foldChannel", () => {
  it.effect(
    "folds 500 top-level messages and 5,000 replies in a bounded transaction that locks the circle first",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChannel(Array.flatMap(Array.range(0, THREADS - 1), threadMessages));
        yield* seedUpload("upload-done");
        yield* seedFile({ messageId: "top_0", sourceFileId: "F_WAIT", fileUploadId: null });
        yield* seedFile({
          messageId: "reply_1_1",
          sourceFileId: "F_DONE",
          fileUploadId: "upload-done",
        });
        const before = yield* readHead;
        const transactions = yield* traceTransactions;
        const transactionOptions = vi.spyOn(db, "$transaction");

        yield* runSlackChannelFold({ importId: IMPORT_ID, channelId: CHANNEL });

        const traced = transactions();
        const postId = (yield* loadChannel).foldedPostId ?? "";
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: postId },
          select: { counts: { select: { commentCount: true, eventCount: true } } },
        });
        const after = yield* readHead;
        const nested = yield* db.teamMessageBoardPostComment.count({
          where: { postId, repliesToId: { not: null } },
        });
        const linked = yield* db.chatArchiveMessage.count({
          where: { importId: IMPORT_ID, promotedAt: { not: null }, commentId: { not: null } },
        });
        const doneComment = yield* db.chatArchiveMessage.findUniqueOrThrow({
          where: { id: "reply_1_1" },
        });
        const upload = yield* db.fileUpload.findUniqueOrThrow({ where: { id: "upload-done" } });
        const waiting = yield* db.chatImportFile.findFirstOrThrow({
          where: { sourceFileId: "F_WAIT" },
        });
        const foldTransactions = Array.filter(traced, isFoldTransaction);
        const foldStatements = Array.flatten(foldTransactions);

        expect(post.counts).toEqual({ commentCount: FOLDED_COMMENTS, eventCount: FOLDED_COMMENTS });
        expect(nested).toBe((THREADS - 1) * REPLIES_PER_THREAD);
        expect(linked).toBe(FOLDED_COMMENTS);
        expect(upload).toMatchObject({
          uploadLocation: "Comment",
          locationId: doneComment.commentId,
        });
        expect(waiting.priority).toBe(0);
        expect(after.postCount).toBe(before.postCount + 1);
        expect(foldTransactions).toHaveLength(1);
        expect(Array.map(transactionOptions.mock.calls, ([, options]) => options)).toContainEqual({
          timeout: 120_000,
        });
        expect(Math.max(...Array.map(traced, Array.length))).toBeLessThanOrEqual(
          FOLD_TRANSACTION_STATEMENT_BUDGET,
        );
        const headWrites = Array.takeRight(foldStatements, 2);
        const locks = Array.filterMap(foldStatements, (sql) =>
          Option.fromNullable(/FROM "(\w+)".* FOR (?:NO KEY )?UPDATE/s.exec(sql)?.[1]),
        );

        expect(Array.every(headWrites, (sql) => sql.includes('"TeamHead"'))).toBe(true);
        expect(Array.map(headWrites, (sql) => sql.trimStart().split(/\s/)[0])).toEqual([
          "WITH",
          "UPDATE",
        ]);
        expect(
          Array.filter(foldStatements, (sql) => /^\s*UPDATE "public"\."Team"\s/.test(sql)),
        ).toStrictEqual([]);
        expect(Array.take(locks, 3)).toEqual(["Team", "ChatImportChannel", "ChatArchiveMessage"]);
        expect(Array.every(Array.drop(locks, 3), (table) => table === "Team")).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );

  it.effect("rejects a second fold of the same channel without touching any row", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedChannel(SMALL_CHANNEL);
      const first = yield* foldDirectly;
      const head = yield* readHead;
      const exit = yield* Effect.exit(foldDirectly);

      expect(exit).toStrictEqual(Exit.fail(new SlackChannelFoldConflict({ channelId: CHANNEL })));
      expect((yield* loadChannel).foldedPostId).toBe(first.postId);
      expect(yield* readHead).toEqual(head);
      expect(yield* db.teamMessageBoardPostComment.count({ where: { postId: first.postId } })).toBe(
        first.replies,
      );
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } })).channelsFolded,
      ).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rolls every write back when the circle update fails, then folds on the next run", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { pglite } = yield* PgliteTestService;

      yield* seedChannel(SMALL_CHANNEL);
      const head = yield* readHead;
      const conversations = yield* countConversations;

      yield* Effect.promise(() =>
        pglite.exec(
          `ALTER TABLE "TeamHead" ADD CONSTRAINT "fold_test_post_count" CHECK ("id" <> '${BRUNO_TEAM_ID}' OR "postCount" <= ${head.postCount})`,
        ),
      );
      const failed = yield* Effect.exit(foldDirectly);

      expect(Exit.isFailure(failed)).toBe(true);
      expect(yield* loadChannel).toMatchObject({ foldedPostId: null, foldSkipReason: null });
      expect(
        yield* db.chatArchiveMessage.count({
          where: { importId: IMPORT_ID, promotedAt: { not: null } },
        }),
      ).toBe(0);
      expect(yield* countConversations).toEqual(conversations);
      expect(yield* readHead).toEqual(head);

      yield* Effect.promise(() =>
        pglite.exec(`ALTER TABLE "TeamHead" DROP CONSTRAINT "fold_test_post_count"`),
      );
      const folded = yield* foldDirectly;

      expect((yield* loadChannel).foldedPostId).toBe(folded.postId);
      expect(folded).toMatchObject({ replies: 2, botReplies: 1, memberReplied: false });
      expect(
        yield* db.chatArchiveMessage.count({
          where: { importId: IMPORT_ID, promotedAt: { not: null } },
        }),
      ).toBe(SMALL_CHANNEL.length);
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("folds a file that finished uploading while the fold was being prepared", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedChannel(SMALL_CHANNEL);
      yield* seedUpload("upload-late");
      yield* seedFile({ messageId: "kickoff", sourceFileId: "F_LATE", fileUploadId: null });
      const uploadLanded = yield* landBeforeNextTransaction(
        `UPDATE "ChatArchiveMessageFile" SET "status" = 'uploaded', "fileUploadId" = 'upload-late' WHERE "sourceFileId" = 'F_LATE'`,
      );
      const folded = yield* foldDirectly;
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: folded.postId },
      });
      const upload = yield* db.fileUpload.findUniqueOrThrow({ where: { id: "upload-late" } });

      expect(uploadLanded()).toBe(true);
      expect(JSON.stringify(post.content)).toContain("upload-late");
      expect(JSON.stringify(post.content)).not.toContain("files/U_KAI/F_LATE");
      expect(upload).toMatchObject({ uploadLocation: "Post", locationId: folded.postId });
    }).pipe(Effect.provide(testLayer)),
  );
});
