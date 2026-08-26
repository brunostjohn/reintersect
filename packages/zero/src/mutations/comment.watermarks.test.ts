import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { commentClientMutators } from "#mutations/index";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const EMPTY_DOC = { type: "doc", content: [] };

const createComment = Effect.fn("createComment")(function* (options: {
  postId: string;
  repliesToId?: string;
  createdAt: number;
}) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: options.postId,
      authorId: AUSTIN_MEMBER_ID,
      repliesToId: options.repliesToId,
      createdAt: new Date(options.createdAt),
      content: EMPTY_DOC,
    },
  });
});

const findBrunoTeamMemberId = Effect.fn("findBrunoTeamMemberId")(function* (postId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost
    .findFirst({ where: { id: postId } })
    .pipe(Effect.andThen(Option.fromNullable));
  const teamMember = yield* db.teamMember
    .findFirst({ where: { teamId: post.teamId, memberId: BRUNO_MEMBER_ID } })
    .pipe(Effect.andThen(Option.fromNullable));

  return teamMember.id;
});

describe("[zero.client] comment.markManyAsRead", () => {
  it.effect(
    "advances existing post and thread watermarks in one call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const teamMemberId = yield* findBrunoTeamMemberId(postId);

        const rootA = yield* createComment({ postId, createdAt: 1000 });
        const subA = yield* createComment({ postId, repliesToId: rootA.id, createdAt: 2000 });
        const rootB = yield* createComment({ postId, createdAt: 3000 });
        const subB = yield* createComment({ postId, repliesToId: rootB.id, createdAt: 4000 });

        yield* db.teamMessageBoardPostSubscriber.create({
          data: { postId, teamMemberId, receiveNotifications: true },
        });
        yield* db.teamMessageBoardPostCommentThreadSubscriber.create({
          data: { commentId: rootA.id, teamMemberId, receiveNotifications: true },
        });
        yield* db.teamMessageBoardPostCommentThreadSubscriber.create({
          data: { commentId: rootB.id, teamMemberId, receiveNotifications: false },
        });

        const result = yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: rootB.id, subscriberId: createId() },
            threads: [
              { commentId: rootA.id, seenSubreplyId: subA.id, subscriberId: createId() },
              { commentId: rootB.id, seenSubreplyId: subB.id, subscriberId: createId() },
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const postSub = yield* db.teamMessageBoardPostSubscriber
          .findFirst({ where: { postId, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(postSub.lastSeenReplyId).toBe(rootB.id);
        expect(postSub.lastSeenReplyTime?.getTime()).toBe(3000);
        expect(postSub.notificationPreference).toBe("following");
        expect(postSub.receiveNotifications).toBe(true);

        const threadSubA = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({ where: { commentId: rootA.id, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(threadSubA.lastSeenSubreplyId).toBe(subA.id);
        expect(threadSubA.lastSeenSubreplyTime?.getTime()).toBe(2000);
        expect(threadSubA.notificationsMuted).toBe(false);
        expect(threadSubA.receiveNotifications).toBe(true);

        const threadSubB = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({ where: { commentId: rootB.id, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(threadSubB.lastSeenSubreplyId).toBe(subB.id);
        expect(threadSubB.notificationsMuted).toBe(true);
        expect(threadSubB.receiveNotifications).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "inserts neutral unmuted watermark rows with the caller-minted ids",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const teamMemberId = yield* findBrunoTeamMemberId(postId);

        const root = yield* createComment({ postId, createdAt: 1000 });
        const sub = yield* createComment({ postId, repliesToId: root.id, createdAt: 2000 });

        const postSubscriberId = createId();
        const threadSubscriberId = createId();

        const result = yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: root.id, subscriberId: postSubscriberId },
            threads: [
              { commentId: root.id, seenSubreplyId: sub.id, subscriberId: threadSubscriberId },
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const postSub = yield* db.teamMessageBoardPostSubscriber
          .findFirst({ where: { postId, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(postSub.id).toBe(postSubscriberId);
        expect(postSub.notificationPreference).toBe("default");
        expect(postSub.receiveNotifications).toBe(false);
        expect(postSub.lastSeenReplyId).toBe(root.id);
        expect(postSub.lastSeenReplyTime?.getTime()).toBe(1000);

        const threadSub = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({ where: { commentId: root.id, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(threadSub.id).toBe(threadSubscriberId);
        expect(threadSub.notificationsMuted).toBe(false);
        expect(threadSub.receiveNotifications).toBe(true);
        expect(threadSub.lastSeenSubreplyId).toBe(sub.id);
        expect(threadSub.lastSeenSubreplyTime?.getTime()).toBe(2000);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never moves a watermark backwards",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const teamMemberId = yield* findBrunoTeamMemberId(postId);

        const oldRoot = yield* createComment({ postId, createdAt: 1000 });
        const newRoot = yield* createComment({ postId, createdAt: 5000 });

        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            postId,
            teamMemberId,
            receiveNotifications: true,
            lastSeenReplyId: newRoot.id,
            lastSeenReplyTime: new Date(5000),
          },
        });

        const result = yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: oldRoot.id, subscriberId: createId() },
            threads: [],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const postSub = yield* db.teamMessageBoardPostSubscriber
          .findFirst({ where: { postId, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(postSub.lastSeenReplyId).toBe(newRoot.id);
        expect(postSub.lastSeenReplyTime?.getTime()).toBe(5000);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "skips stale entries without losing the rest of the batch",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const otherPostId = testPostId(1);
        const teamMemberId = yield* findBrunoTeamMemberId(postId);

        const root = yield* createComment({ postId, createdAt: 1000 });
        const sub = yield* createComment({ postId, repliesToId: root.id, createdAt: 2000 });
        const foreignRoot = yield* createComment({ postId: otherPostId, createdAt: 3000 });
        const unrelatedRoot = yield* createComment({ postId, createdAt: 4000 });

        const result = yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: foreignRoot.id, subscriberId: createId() },
            threads: [
              { commentId: root.id, seenSubreplyId: sub.id, subscriberId: createId() },
              { commentId: unrelatedRoot.id, seenSubreplyId: createId(), subscriberId: createId() },
              { commentId: sub.id, seenSubreplyId: root.id, subscriberId: createId() },
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const postSub = yield* db.teamMessageBoardPostSubscriber.findFirst({
          where: { postId, teamMemberId },
        });
        expect(postSub).toBeNull();

        const threadSub = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({ where: { commentId: root.id, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(threadSub.lastSeenSubreplyId).toBe(sub.id);

        const skippedSubs = yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
          where: { commentId: { in: [unrelatedRoot.id, sub.id] }, teamMemberId },
        });
        expect(skippedSubs).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "fails without writes when the caller has no access to the post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);

        const root = yield* createComment({ postId, createdAt: 1000 });

        const result = yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: root.id, subscriberId: createId() },
            threads: [],
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: { postId, teamMember: { memberId: FABIA_MEMBER_ID } },
        });
        expect(subscribers).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an empty batch and duplicate thread roots at the schema boundary",
    Effect.fn(
      function* () {
        const postId = testPostId(0);

        const emptyResult = yield* runMutator(commentClientMutators.markManyAsRead, {
          args: { postId, threads: [] },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(Exit.isFailure(emptyResult)).toBe(true);

        const duplicateResult = yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            threads: [
              { commentId: "same", seenSubreplyId: createId(), subscriberId: createId() },
              { commentId: "same", seenSubreplyId: createId(), subscriberId: createId() },
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(Exit.isFailure(duplicateResult)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
