import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { buildSortPath, createUlid } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Exit, Option } from "effect";
import {
  appStreamActorId,
  createAllDbsLayer,
  runMutator,
  seedAppConversation,
  seedAppStream,
} from "#__test__/index";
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

  const comment = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: options.postId,
      authorId: AUSTIN_MEMBER_ID,
      repliesToId: options.repliesToId,
      createdAt: new Date(options.createdAt),
      content: EMPTY_DOC,
    },
  });
  const eventId = createUlid(options.createdAt);
  const parentEvent = options.repliesToId
    ? yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
        where: { replyId: options.repliesToId },
      })
    : undefined;

  yield* db.teamMessageBoardPostEvent.create({
    data: {
      id: eventId,
      parentId: parentEvent?.id,
      replyId: comment.id,
      rootPostId: options.postId,
      sortPath: parentEvent ? buildSortPath(parentEvent.id, eventId) : eventId,
    },
  });
  yield* db.teamMessageBoardEvent.update({
    where: { postId: options.postId },
    data: { activitySortPath: eventId },
  });

  return { ...comment, eventId };
});

interface CreateAppReplyOptions {
  postId: string;
  appStreamId: string;
  createdAt: number;
}

const createAppReply = Effect.fn("createAppReply")(function* ({
  postId,
  appStreamId,
  createdAt,
}: CreateAppReplyOptions) {
  const db = yield* PrismaService;
  const eventId = createUlid(createdAt);

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId,
      authorId: appStreamActorId(appStreamId),
      createdAt: new Date(createdAt),
      content: EMPTY_DOC,
    },
  });
  yield* db.teamMessageBoardPostEvent.create({
    data: { id: eventId, replyId: reply.id, rootPostId: postId, sortPath: eventId },
  });

  return reply;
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
    "viewing an unpromoted app conversation never flags unread activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId,
          lastAppActivityAt: new Date(1000),
        });
        const teamMemberId = yield* findBrunoTeamMemberId(postId);
        yield* createAppReply({ postId, appStreamId, createdAt: 2000 });
        const latestReply = yield* createAppReply({ postId, appStreamId, createdAt: 3000 });

        expect(yield* db.teamMessageBoardEvent.findUnique({ where: { postId } })).toBeNull();

        yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: latestReply.id, subscriberId: createId() },
            threads: [],
          },
          ctx: BRUNO_CTX,
        });

        const postSub = yield* db.teamMessageBoardPostSubscriber
          .findFirst({ where: { postId, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(postSub).toMatchObject({
          hasUnreadActivity: false,
          lastSeenActivityId: null,
          lastSeenReplyId: latestReply.id,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "advances existing watermarks without changing notification preferences",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const teamMemberId = yield* findBrunoTeamMemberId(postId);

        const rootA = yield* createComment({ postId, createdAt: 1000 });
        const subA = yield* createComment({ postId, repliesToId: rootA.id, createdAt: 2000 });
        const rootB = yield* createComment({ postId, createdAt: 3000 });
        const subB = yield* createComment({ postId, repliesToId: rootB.id, createdAt: 4000 });
        const notificationId = "comment-watermark-notification";

        yield* db.teamMessageBoardPostSubscriber.create({
          data: { postId, teamMemberId, notificationPreference: "following" },
        });
        yield* db.teamMessageBoardPostCommentThreadSubscriber.create({
          data: { commentId: rootA.id, teamMemberId, notificationsMuted: false },
        });
        yield* db.teamMessageBoardPostCommentThreadSubscriber.create({
          data: { commentId: rootB.id, teamMemberId, notificationsMuted: true },
        });
        yield* db.notification.create({
          data: {
            activeEpisodeGroupId: postId,
            body: "Unread post activity",
            data: {},
            id: notificationId,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "new-post-activity",
            readKeys: [NotificationKeys.post(postId)],
          },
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
        expect(postSub.lastSeenActivityId).toBe(subB.eventId);
        expect(postSub.notificationPreference).toBe("following");

        const threadSubA = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({ where: { commentId: rootA.id, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(threadSubA.lastSeenSubreplyId).toBe(subA.id);
        expect(threadSubA.lastSeenSubreplyTime?.getTime()).toBe(2000);
        expect(threadSubA.notificationsMuted).toBe(false);

        const threadSubB = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({ where: { commentId: rootB.id, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(threadSubB.lastSeenSubreplyId).toBe(subB.id);
        expect(threadSubB.notificationsMuted).toBe(true);

        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { activeEpisodeGroupId: true, isRead: true },
          }),
        ).toEqual({ activeEpisodeGroupId: null, isRead: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "does not close newer post activity from an older visible watermark",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const teamMemberId = yield* findBrunoTeamMemberId(postId);
        const olderRoot = yield* createComment({ postId, createdAt: 1000 });
        yield* createComment({ postId, createdAt: 2000 });
        const notificationId = "newer-comment-watermark-notification";

        yield* db.teamMessageBoardPostSubscriber.create({
          data: { postId, teamMemberId, notificationPreference: "following" },
        });
        yield* db.notification.create({
          data: {
            activeEpisodeGroupId: postId,
            body: "Newer unread post activity",
            data: {},
            id: notificationId,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "new-post-activity",
            readKeys: [NotificationKeys.post(postId)],
          },
        });

        yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: olderRoot.id, subscriberId: createId() },
            threads: [],
          },
          ctx: BRUNO_CTX,
        });

        const postSub = yield* db.teamMessageBoardPostSubscriber
          .findFirst({ where: { postId, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(postSub.lastSeenReplyId).toBe(olderRoot.id);
        expect(postSub.lastSeenActivityId).toBeNull();
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { activeEpisodeGroupId: true, isRead: true },
          }),
        ).toEqual({ activeEpisodeGroupId: postId, isRead: false });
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
        expect(postSub.lastSeenReplyId).toBe(root.id);
        expect(postSub.lastSeenReplyTime?.getTime()).toBe(1000);
        expect(postSub.lastSeenActivityId).toBe(sub.eventId);

        const threadSub = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({ where: { commentId: root.id, teamMemberId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(threadSub.id).toBe(threadSubscriberId);
        expect(threadSub.notificationsMuted).toBe(false);
        expect(threadSub.lastSeenSubreplyId).toBe(sub.id);
        expect(threadSub.lastSeenSubreplyTime?.getTime()).toBe(2000);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "does not sweep post notifications for thread-only watermarks",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const teamMemberId = yield* findBrunoTeamMemberId(postId);
        const root = yield* createComment({ postId, createdAt: 1000 });
        const sub = yield* createComment({ postId, repliesToId: root.id, createdAt: 2000 });
        const notificationId = "thread-only-watermark-notification";

        yield* db.notification.create({
          data: {
            activeEpisodeGroupId: postId,
            body: "Unread post activity",
            data: {},
            id: notificationId,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "new-post-activity",
            readKeys: [NotificationKeys.post(postId)],
          },
        });

        const result = yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            threads: [{ commentId: root.id, seenSubreplyId: sub.id, subscriberId: createId() }],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPostCommentThreadSubscriber.findFirst({
            where: { commentId: root.id, teamMemberId },
          }),
        ).toEqual(expect.objectContaining({ lastSeenSubreplyId: sub.id }));
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { activeEpisodeGroupId: true, isRead: true },
          }),
        ).toEqual({ activeEpisodeGroupId: postId, isRead: false });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "advances only the current circle's watermarks when a moved post retains old subscribers",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const postRow = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const currentMembership = yield* db.teamMember.create({
          data: { teamId: postRow.teamId, memberId: FABIA_MEMBER_ID, role: "member" },
        });
        const teamMemberId = currentMembership.id;
        const otherCircleCreatedAt = new Date();
        const otherCircle = yield* db.team.create({
          data: {
            name: "Previous circle",
            slug: "previous-circle",
            emoji: "circle",
            orgId: REINTERSECT_ORG_ID,
            createdAt: otherCircleCreatedAt,
            head: { create: { createdAt: otherCircleCreatedAt } },
          },
        });
        const oldMembership = yield* db.teamMember.create({
          data: { teamId: otherCircle.id, memberId: FABIA_MEMBER_ID, role: "member" },
        });
        const root = yield* createComment({ postId, createdAt: 1000 });
        const sub = yield* createComment({ postId, repliesToId: root.id, createdAt: 2000 });
        const oldPostSub = yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: "a-old-post-subscriber",
            postId,
            teamMemberId: oldMembership.id,
            lastSeenReplyId: root.id,
            lastSeenReplyTime: new Date(1000),
          },
        });
        const oldThreadSub = yield* db.teamMessageBoardPostCommentThreadSubscriber.create({
          data: {
            id: "z-old-thread-subscriber",
            commentId: root.id,
            teamMemberId: oldMembership.id,
            lastSeenSubreplyId: sub.id,
            lastSeenSubreplyTime: new Date(2000),
          },
        });
        const currentPostSub = yield* db.teamMessageBoardPostSubscriber.create({
          data: { id: "b-current-post-subscriber", postId, teamMemberId },
        });
        const currentThreadSub = yield* db.teamMessageBoardPostCommentThreadSubscriber.create({
          data: { id: "b-current-thread-subscriber", commentId: root.id, teamMemberId },
        });

        yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: root.id, subscriberId: createId() },
            threads: [{ commentId: root.id, seenSubreplyId: sub.id, subscriberId: createId() }],
          },
          ctx: { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID },
        });

        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: { id: currentPostSub.id },
          }),
        ).toMatchObject({ lastSeenReplyId: root.id, lastSeenReplyTime: new Date(1000) });
        expect(
          yield* db.teamMessageBoardPostCommentThreadSubscriber.findUniqueOrThrow({
            where: { id: currentThreadSub.id },
          }),
        ).toMatchObject({ lastSeenSubreplyId: sub.id, lastSeenSubreplyTime: new Date(2000) });
        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: { id: oldPostSub.id },
          }),
        ).toEqual(oldPostSub);
        expect(
          yield* db.teamMessageBoardPostCommentThreadSubscriber.findUniqueOrThrow({
            where: { id: oldThreadSub.id },
          }),
        ).toEqual(oldThreadSub);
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
            notificationPreference: "following",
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
    "does nothing when the post is unavailable to the optimistic replica",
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

        expect(result).toStrictEqual(Exit.succeed(undefined));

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
