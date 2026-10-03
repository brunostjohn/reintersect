import type { PromotionThread } from "#slackImport/promotion";
import { describe, expect, it } from "@effect/vitest";
import {
  ensureMemberActor,
  type PrismaClient,
  PrismaClientService,
  PrismaService,
} from "@reintersect/database";
import { decodeUlidTime, deterministicUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { loadPromotionCandidates, promoteThread } from "#slackImport/promotion";

const IMPORT_ID = "slack-import-promotion";
const CHANNEL = "C_ENG";
const LARGE_THREAD_REPLIES = 3000;
const LARGE_THREAD_SECONDS = 1_785_600_000;

const operations: string[] = [];

const pendingFileRaces: ((client: PrismaClient) => Promise<unknown>)[] = [];

const dbsLayer = createAllDbsLayer({ seed: true });

const withExtendedPrisma = (extend: (client: PrismaClient) => unknown) =>
  Layer.merge(
    dbsLayer,
    Layer.fresh(PrismaService.Default).pipe(
      Layer.provide(
        Layer.effect(
          PrismaClientService,
          Effect.map(PrismaClientService, (client) => extend(client) as PrismaClient),
        ),
      ),
      Layer.provide(dbsLayer),
    ),
  );

const testLayer = withExtendedPrisma((client) =>
  client.$extends({
    query: {
      $allOperations: ({ operation, args, query }) => {
        operations.push(operation);
        return query(args);
      },
    },
  }),
);

const fileRaceLayer = withExtendedPrisma((client) =>
  client.$extends({
    query: {
      slackArchiveMessageFile: {
        findMany: async ({ args, query }) => {
          const files = await query(args);

          await Promise.all(Array.map(pendingFileRaces.splice(0), (race) => race(client)));
          return files;
        },
      },
    },
  }),
);

const commitLogUpload = (client: PrismaClient) =>
  client.$transaction([
    client.fileUpload.create({
      data: {
        id: "upload-log",
        fileName: "deploy.log",
        mimeType: "text/plain",
        fileSize: 2048,
        memberId: BRUNO_MEMBER_ID,
        uploadLocation: "SlackArchive",
        locationId: "sam_parent",
        bucket: "aphrodite",
        objectUrl: `${REINTERSECT_ORG_ID}/files/upload-log`,
        status: "Uploaded",
      },
    }),
    client.slackImportFile.updateMany({
      where: { importId: IMPORT_ID, slackFileId: "F_LOG" },
      data: { status: "uploaded", fileUploadId: "upload-log" },
    }),
    client.slackArchiveMessageFile.updateMany({
      where: { importId: IMPORT_ID, slackFileId: "F_LOG" },
      data: { status: "uploaded", fileUploadId: "upload-log" },
    }),
  ]);

interface ArchiveRow {
  readonly id: string;
  readonly ts: string;
  readonly kind: "message" | "threadParent" | "threadReply" | "broadcast";
  readonly authorId: string;
  readonly text: string;
  readonly threadTs?: string;
}

const archiveRow = ({ id, ts, kind, authorId, text, threadTs }: ArchiveRow) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  slackChannelId: CHANNEL,
  slackChannelName: "eng",
  ts,
  threadTs: threadTs ?? (kind === "threadParent" ? ts : null),
  kind,
  authorId,
  content: textDocument(text),
  plainText: text,
  createdAt: new Date(Number(ts) * 1000),
});

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source: "export",
    },
  });
  yield* db.user.create({
    data: { id: "promo-user", email: "lin@example.test", emailVerified: true, name: "Lin Park" },
  });
  const member = yield* db.member.create({
    data: {
      id: "promo-member",
      organizationId: REINTERSECT_ORG_ID,
      userId: "promo-user",
      role: "member",
    },
  });
  yield* Effect.promise(() => ensureMemberActor(client, member));
  yield* db.slackImportPerson.createMany({
    data: [
      {
        id: "person-member",
        importId: IMPORT_ID,
        slackUserId: "U_LIN",
        displayName: "lin",
        matchedUserId: "promo-user",
        matchedMemberId: "promo-member",
        inviteDecision: "existing",
      },
      { id: "person-guest", importId: IMPORT_ID, slackUserId: "U_KAI", displayName: "Kai" },
      {
        id: "person-bot",
        importId: IMPORT_ID,
        slackUserId: "B_CI",
        displayName: "CI",
        isBot: true,
      },
    ],
  });
  yield* db.slackArchiveMessage.createMany({
    data: [
      archiveRow({
        id: "sam_parent",
        ts: "1785578400.000100",
        kind: "threadParent",
        authorId: "person-guest",
        text: "Deploy is stuck on the migration step. Can someone look?",
      }),
      archiveRow({
        id: "sam_reply_member",
        ts: "1785578460.000200",
        kind: "threadReply",
        authorId: "person-member",
        text: "Looking now",
        threadTs: "1785578400.000100",
      }),
      archiveRow({
        id: "sam_reply_bot",
        ts: "1785578470.000300",
        kind: "threadReply",
        authorId: "person-bot",
        text: "Build failed",
        threadTs: "1785578400.000100",
      }),
      archiveRow({
        id: "sam_reply_broadcast",
        ts: "1785578520.000400",
        kind: "broadcast",
        authorId: "person-guest",
        text: "Fixed, thanks",
        threadTs: "1785578400.000100",
      }),
      archiveRow({
        id: "sam_bot_parent",
        ts: "1785578600.000500",
        kind: "threadParent",
        authorId: "person-bot",
        text: "Nightly build report",
      }),
      archiveRow({
        id: "sam_bot_parent_reply",
        ts: "1785578660.000600",
        kind: "threadReply",
        authorId: "person-guest",
        text: "Why did it fail?",
        threadTs: "1785578600.000500",
      }),
      archiveRow({
        id: "sam_lonely_parent",
        ts: "1785578700.000700",
        kind: "threadParent",
        authorId: "person-guest",
        text: "Only a bot answered this",
      }),
      archiveRow({
        id: "sam_lonely_bot_reply",
        ts: "1785578760.000800",
        kind: "threadReply",
        authorId: "person-bot",
        text: "Automated answer",
        threadTs: "1785578700.000700",
      }),
      archiveRow({
        id: "sam_plain",
        ts: "1785578800.000900",
        kind: "message",
        authorId: "person-member",
        text: "Standalone message",
      }),
    ],
  });
  yield* db.fileUpload.create({
    data: {
      id: "upload-graph",
      fileName: "graph.png",
      mimeType: "image/png",
      fileSize: 512,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: "SlackArchive",
      locationId: "sam_reply_member",
      bucket: "aphrodite",
      objectUrl: `${REINTERSECT_ORG_ID}/files/upload-graph`,
      status: "Uploaded",
    },
  });
  yield* db.slackImportFile.createMany({
    data: [
      {
        importId: IMPORT_ID,
        slackFileId: "F_LOG",
        name: "deploy.log",
        mimetype: "text/plain",
        sizeBytes: 2048,
        permalink: "https://acme.slack.com/files/U_KAI/F_LOG/deploy.log",
        firstMessageId: "sam_parent",
        messageAt: new Date(1_785_578_400_000),
      },
      {
        importId: IMPORT_ID,
        slackFileId: "F_GRAPH",
        name: "graph.png",
        mimetype: "image/png",
        sizeBytes: 512,
        firstMessageId: "sam_reply_member",
        messageAt: new Date(1_785_578_460_000),
        status: "uploaded",
        fileUploadId: "upload-graph",
      },
    ],
  });
  yield* db.slackArchiveMessageFile.createMany({
    data: [
      {
        messageId: "sam_parent",
        importId: IMPORT_ID,
        slackFileId: "F_LOG",
        position: 0,
        name: "deploy.log",
        mimetype: "text/plain",
        sizeBytes: 2048,
        permalink: "https://acme.slack.com/files/U_KAI/F_LOG/deploy.log",
        status: "pending",
      },
      {
        messageId: "sam_reply_member",
        importId: IMPORT_ID,
        slackFileId: "F_GRAPH",
        position: 0,
        name: "graph.png",
        mimetype: "image/png",
        sizeBytes: 512,
        status: "uploaded",
        fileUploadId: "upload-graph",
      },
    ],
  });
});

const seedLargeThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  const parentTs = `${LARGE_THREAD_SECONDS}.000100`;
  const rows = [
    archiveRow({
      id: "sam_large_parent",
      ts: parentTs,
      kind: "threadParent",
      authorId: "person-guest",
      text: "Which region should the new cluster run in?",
    }),
    ...Array.makeBy(LARGE_THREAD_REPLIES, (index) =>
      archiveRow({
        id: `sam_large_reply_${String(index).padStart(4, "0")}`,
        ts: `${LARGE_THREAD_SECONDS + 1 + index}.000200`,
        kind: "threadReply",
        authorId: index % 2 === 0 ? "person-member" : "person-guest",
        text: `Option ${index}`,
        threadTs: parentTs,
      }),
    ),
  ];

  yield* Effect.forEach(
    Array.chunksOf(rows, 500),
    (data) => db.slackArchiveMessage.createMany({ data }),
    { discard: true },
  );
});

const candidates = loadPromotionCandidates({
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  after: Option.none(),
});

const promoteAll = (threads: ReadonlyArray<PromotionThread>) =>
  Effect.forEach(threads, (thread) =>
    promoteThread({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID, thread }),
  );

describe("slack thread promotion", () => {
  it.effect("selects human threads with a human reply only", () =>
    Effect.gen(function* () {
      yield* seed;
      const { threads, nextCursor } = yield* candidates;

      expect(
        Array.map(threads, ({ parent, replies }) => [
          parent.id,
          Array.map(replies, ({ id }) => id),
        ]),
      ).toEqual([["sam_parent", ["sam_reply_member", "sam_reply_broadcast"]]]);
      expect(nextCursor).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a channel waiting to fold out of thread promotion", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.slackImportChannel.create({
        data: { importId: IMPORT_ID, slackChannelId: CHANNEL, name: "eng", decision: "fold" },
      });
      const folding = yield* candidates;

      yield* db.slackImportChannel.updateMany({
        where: { importId: IMPORT_ID, slackChannelId: CHANNEL },
        data: { foldSkipReason: "overCap" },
      });
      const skipped = yield* candidates;

      expect(folding.threads).toEqual([]);
      expect(Array.map(skipped.threads, ({ parent }) => parent.id)).toEqual(["sam_parent"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes the conversation, replies, back-links and counters", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const before = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });
      const { threads } = yield* candidates;
      const [promoted] = yield* promoteAll(threads);

      const guest = yield* db.slackImportPerson.findUniqueOrThrow({
        where: { id: "person-guest" },
      });
      const postEventId = deterministicUlid(1_785_578_400_000, "slack-post:sam_parent");
      const postId = `deploy-is-stuck-on-the-migration-step-${postEventId.slice(-8).toLowerCase()}`;
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: postId },
        include: {
          feedEvent: true,
          comments: { orderBy: { createdAt: "asc" }, include: { event: true } },
        },
      });
      const after = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });
      const links = yield* db.slackArchiveMessage.findMany({
        where: { importId: IMPORT_ID, promotedAt: { not: null } },
        orderBy: { id: "asc" },
      });
      const files = yield* db.slackImportFile.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { slackFileId: "asc" },
      });
      const upload = yield* db.fileUpload.findUniqueOrThrow({ where: { id: "upload-graph" } });
      const activity = yield* db.teamMessageBoardActivity.count({ where: { postId } });
      const subscribers = yield* db.teamMessageBoardPostSubscriber.count({ where: { postId } });
      const [memberComment, guestComment] = post.comments;
      const replyEventId = guestComment?.event?.id ?? "";

      expect(promoted).toEqual(Option.some({ postId, replies: 2, memberReplied: true }));
      expect(post).toMatchObject({
        title: textDocument("Deploy is stuck on the migration step."),
        authorId: guest.actorId,
        appStreamId: null,
        createdAt: new Date(1_785_578_400_000),
        commentCount: 2,
        eventCount: 2,
        feedEvent: { id: postEventId, sortPath: postEventId, activitySortPath: replyEventId },
      });
      expect(post.content).toEqual({
        type: "doc",
        content: [
          ...(textDocument("Deploy is stuck on the migration step. Can someone look?").content ??
            []),
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "deploy.log",
                marks: [
                  {
                    type: "link",
                    attrs: { href: "https://acme.slack.com/files/U_KAI/F_LOG/deploy.log" },
                  },
                ],
              },
            ],
          },
        ],
      });
      expect(memberComment).toMatchObject({
        authorId: "promo-member",
        repliesToId: null,
        createdAt: new Date(1_785_578_460_000),
        event: { kind: "reply", parentId: null, rootPostId: postId },
      });
      expect(memberComment?.content).toMatchObject({
        content: [
          { type: "paragraph" },
          { type: "image", attrs: { id: "upload-graph", src: "upload-graph" } },
        ],
      });
      expect(guestComment).toMatchObject({ authorId: guest.actorId, repliesToId: null });
      expect(memberComment?.event?.sortPath).toBe(memberComment?.event?.id);
      expect((memberComment?.event?.id ?? "") < replyEventId).toBe(true);
      expect(decodeUlidTime(replyEventId)).toBe(1_785_578_520_000);
      expect(
        Array.map(links, ({ id, postId: linkedPost, commentId }) => [
          id,
          linkedPost,
          commentId === null ? null : "comment",
        ]),
      ).toEqual([
        ["sam_parent", postId, null],
        ["sam_reply_broadcast", null, "comment"],
        ["sam_reply_member", null, "comment"],
      ]);
      expect(Array.map(files, ({ slackFileId, priority }) => [slackFileId, priority])).toEqual([
        ["F_GRAPH", 1],
        ["F_LOG", 0],
      ]);
      expect(upload).toMatchObject({ uploadLocation: "Comment", locationId: memberComment?.id });
      expect([activity, subscribers]).toEqual([0, 0]);
      expect(after.postCount).toBe(before.postCount + 1);
      expect(after.eventCount).toBe(before.eventCount + 1);
      expect(after.latestActivityId).toBe(
        before.latestActivityId !== null && before.latestActivityId > replyEventId
          ? before.latestActivityId
          : replyEventId,
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("moves the circle's latest activity forward and never back", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.team.update({ where: { id: BRUNO_TEAM_ID }, data: { latestActivityId: null } });
      const { threads } = yield* candidates;
      yield* promoteAll(threads);
      const first = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });

      yield* db.team.update({
        where: { id: BRUNO_TEAM_ID },
        data: { latestActivityId: deterministicUlid(1_893_456_000_000, "newer") },
      });
      yield* db.slackArchiveMessage.createMany({
        data: [
          archiveRow({
            id: "sam_second_parent",
            ts: "1785579000.001000",
            kind: "threadParent",
            authorId: "person-member",
            text: "Second thread",
          }),
          archiveRow({
            id: "sam_second_reply",
            ts: "1785579060.001100",
            kind: "threadReply",
            authorId: "person-guest",
            text: "Second reply",
            threadTs: "1785579000.001000",
          }),
        ],
      });
      const next = yield* candidates;
      yield* promoteAll(next.threads);
      const second = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });

      expect(first.latestActivityId).not.toBeNull();
      expect(decodeUlidTime(first.latestActivityId ?? "")).toBe(1_785_578_520_000);
      expect(second.latestActivityId).toBe(deterministicUlid(1_893_456_000_000, "newer"));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never promotes a thread twice, even after its conversation is deleted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const { threads } = yield* candidates;
      const [promoted] = yield* promoteAll(threads);
      const replay = yield* promoteAll(threads);
      const afterPromotion = yield* candidates;

      yield* db.teamMessageBoardPost.delete({
        where: { id: Option.getOrThrow(promoted ?? Option.none()).postId },
      });
      const afterDelete = yield* candidates;
      const parent = yield* db.slackArchiveMessage.findUniqueOrThrow({
        where: { id: "sam_parent" },
      });

      expect(replay).toEqual([Option.none()]);
      expect(afterPromotion.threads).toEqual([]);
      expect(afterDelete.threads).toEqual([]);
      expect(parent.postId).toBeNull();
      expect(parent.promotedAt).not.toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rolls back a concurrent duplicate promotion", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const before = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });
      const { threads } = yield* candidates;
      const results = yield* Effect.all([promoteAll(threads), promoteAll(threads)], {
        concurrency: "unbounded",
      });
      const after = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });
      const comments = yield* db.teamMessageBoardPostComment.count({
        where: { post: { slackArchiveMessage: { id: "sam_parent" } } },
      });

      expect(Array.filter(Array.flatten(results), Option.isSome)).toHaveLength(1);
      expect(after.postCount).toBe(before.postCount + 1);
      expect(comments).toBe(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("promotes a 3,000-reply thread in a fixed number of statements", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* seedLargeThread;
      const before = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });
      const { threads } = yield* candidates;
      const thread = yield* Array.findFirst(
        threads,
        ({ parent }) => parent.id === "sam_large_parent",
      );

      operations.length = 0;
      const transactions = vi.spyOn(db, "$transaction");
      const promoted = yield* promoteThread({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID, thread });
      const statements = operations.splice(0);
      const transactionOptions = Array.map(transactions.mock.calls, ([, options]) => options);

      transactions.mockRestore();

      const { postId } = yield* promoted;
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: postId },
        select: { commentCount: true, eventCount: true, _count: { select: { comments: true } } },
      });
      const linked = yield* db.slackArchiveMessage.count({
        where: { id: { startsWith: "sam_large_" }, promotedAt: { not: null } },
      });
      const after = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });

      expect(statements).toEqual([
        "create",
        "updateMany",
        "findUniqueOrThrow",
        "upsert",
        "findMany",
        "findMany",
        "$queryRaw",
        "$queryRaw",
        "count",
        "findMany",
        "findUniqueOrThrow",
        "create",
        "create",
        "createMany",
        "createMany",
        "$executeRaw",
        "updateMany",
        "update",
      ]);
      expect(transactionOptions).toEqual([{ timeout: 30_000 }]);
      expect(promoted).toEqual(
        Option.some({ postId, replies: LARGE_THREAD_REPLIES, memberReplied: true }),
      );
      expect(post).toEqual({
        commentCount: LARGE_THREAD_REPLIES,
        eventCount: LARGE_THREAD_REPLIES,
        _count: { comments: LARGE_THREAD_REPLIES },
      });
      expect(linked).toBe(LARGE_THREAD_REPLIES + 1);
      expect(after.postCount).toBe(before.postCount + 1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("treats re-running a promoted thread as a no-op", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const snapshot = Effect.all({
        team: db.team.findUniqueOrThrow({
          where: { id: BRUNO_TEAM_ID },
          select: { postCount: true, eventCount: true, latestActivityId: true },
        }),
        posts: db.teamMessageBoardPost.count({ where: { teamId: BRUNO_TEAM_ID } }),
        comments: db.teamMessageBoardPostComment.count({
          where: { post: { teamId: BRUNO_TEAM_ID } },
        }),
        links: db.slackArchiveMessage.findMany({
          where: { importId: IMPORT_ID },
          orderBy: { id: "asc" },
          select: { id: true, postId: true, commentId: true, promotedAt: true },
        }),
        upload: db.fileUpload.findUniqueOrThrow({
          where: { id: "upload-graph" },
          select: { uploadLocation: true, locationId: true, updatedAt: true },
        }),
      });

      yield* seed;
      const { threads } = yield* candidates;
      yield* promoteAll(threads);
      const before = yield* snapshot;

      operations.length = 0;
      const replay = yield* promoteAll(threads);
      const statements = operations.splice(0);

      const after = yield* snapshot;

      expect(replay).toEqual([Option.none()]);
      expect(after).toEqual(before);
      expect(Array.intersection(statements, ["$queryRaw", "$executeRaw", "createMany"])).toEqual(
        [],
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("re-plans a thread whose file finished uploading while it was planned", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const { threads } = yield* candidates;

      pendingFileRaces.push(commitLogUpload);
      const [promoted] = yield* promoteAll(threads);
      const { postId } = yield* promoted ?? Option.none();
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
      const upload = yield* db.fileUpload.findUniqueOrThrow({ where: { id: "upload-log" } });

      expect(pendingFileRaces).toEqual([]);
      expect(post.content).toMatchObject({
        content: [
          { type: "paragraph" },
          { type: "file", attrs: { id: "upload-log", title: "deploy.log" } },
        ],
      });
      expect(upload).toMatchObject({ uploadLocation: "Post", locationId: postId });
    }).pipe(Effect.provide(fileRaceLayer)),
  );
});
