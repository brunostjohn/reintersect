import { buildSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import {
  inAccessiblePostBySession,
  isActiveTeamMemberBySession,
  type SessionCtx,
} from "#helpers/index";

interface ComputeEventPlacementOptions {
  eventId: string;
  rootPostId: string;
  repliesToId?: string;
}

export const computeEventPlacement = Effect.fn("comment.computeEventPlacement.client")(function* ({
  eventId,
  rootPostId,
  repliesToId,
}: ComputeEventPlacementOptions) {
  const tx = yield* TransactionService;

  if (repliesToId === undefined) {
    return { parentId: null, sortPath: buildSortPath(null, eventId), mintedParent: false };
  }

  const parentComment = yield* tx
    .run(builder.teamMessageBoardPostComment.where("id", "=", repliesToId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  if (parentComment.postId !== rootPostId || parentComment.repliesToId != null) {
    return yield* Effect.fail(
      new InvalidArgumentException({
        message: "Replies can only target top-level replies of the same conversation",
        argumentName: "repliesToId",
      }),
    );
  }

  const parentEventMaybe = yield* tx
    .run(builder.teamMessageBoardPostEvent.where("replyId", "=", repliesToId).one())
    .pipe(Effect.map(Option.fromNullable));

  const parentEvent = yield* Option.match(parentEventMaybe, {
    onSome: (event) => Effect.succeed({ id: event.id, sortPath: event.sortPath, minted: false }),
    onNone: Effect.fn("comment.mintParentEvent.client")(function* () {
      const parentEventId = deterministicUlid(parentComment.createdAt, parentComment.id);
      const sortPath = buildSortPath(null, parentEventId);

      yield* tx.mutate.teamMessageBoardPostEvent.insert({
        id: parentEventId,
        rootPostId,
        parentId: null,
        sortPath,
        replyId: parentComment.id,
      });

      return { id: parentEventId, sortPath, minted: true };
    }),
  });

  return {
    parentId: parentEvent.id,
    sortPath: buildSortPath(parentEvent.sortPath, eventId),
    mintedParent: parentEvent.minted,
  };
});

interface AdjustPostCountersOptions {
  postId: string;
  commentDelta: number;
  eventDelta: number;
}

export const adjustLockedPostCounters = Effect.fn("comment.adjustLockedPostCounters.client")(
  function* ({ postId, commentDelta, eventDelta }: AdjustPostCountersOptions) {
    const tx = yield* TransactionService;

    const post = yield* tx
      .run(builder.teamMessageBoardPost.where("id", "=", postId).one())
      .pipe(Effect.andThen(Option.fromNullable));

    yield* tx.mutate.teamMessageBoardPost.update({
      id: postId,
      commentCount: Math.max(0, post.commentCount + commentDelta),
      eventCount: Math.max(0, post.eventCount + eventDelta),
    });
  },
);

interface AutoSubscribeOptions {
  threadCommentId: string;
  postId: string;
  teamMemberId: string;
  threadSubscriberId: string;
  postSubscriberId: string;
  memberId: string;
  userId: string;
  orgId: string;
}

export const autoSubscribeToThreadAndPost = Effect.fn("comment.autoSubscribe.client")(function* ({
  threadCommentId,
  postId,
  teamMemberId,
  threadSubscriberId,
  postSubscriberId,
  memberId,
  userId,
  orgId,
}: AutoSubscribeOptions) {
  const tx = yield* TransactionService;

  const threadSubscribers = yield* tx.run(
    builder.teamMessageBoardPostCommentThreadSubscriber
      .where("commentId", "=", threadCommentId)
      .whereExists("teamMember", isActiveTeamMemberBySession({ memberId, userId, orgId })),
  );

  if (threadSubscribers.length === 0) {
    yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
      id: threadSubscriberId,
      commentId: threadCommentId,
      teamMemberId,
      receiveNotifications: true,
    });
  }

  const mutedThreadSubscribers = threadSubscribers
    .filter(({ receiveNotifications }) => !receiveNotifications)
    .map(({ id: subscriberId }) => ({ id: subscriberId, receiveNotifications: true }));

  if (mutedThreadSubscribers.length > 0) {
    yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.updateMany(mutedThreadSubscribers);
  }

  const postSubscribers = yield* tx.run(
    builder.teamMessageBoardPostSubscriber
      .where("postId", "=", postId)
      .whereExists("teamMember", isActiveTeamMemberBySession({ memberId, userId, orgId })),
  );

  if (postSubscribers.length === 0) {
    yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
      id: postSubscriberId,
      postId,
      teamMemberId,
      receiveNotifications: true,
    });
  }

  const mutedPostSubscribers = postSubscribers
    .filter(({ receiveNotifications }) => !receiveNotifications)
    .map(({ id: subscriberId }) => ({ id: subscriberId, receiveNotifications: true }));

  if (mutedPostSubscribers.length > 0) {
    yield* tx.mutate.teamMessageBoardPostSubscriber.updateMany(mutedPostSubscribers);
  }
});

export const assertCommentOwnership = Effect.fn("comment.assertOwnership.client")(function* (
  commentId: string,
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  const comment = yield* tx
    .run(
      inAccessiblePostBySession(ctx)(builder.teamMessageBoardPostComment)
        .where("id", "=", commentId)
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  if (comment.authorId !== ctx.memberId) {
    return yield* new NotAllowedException({ message: "You can only modify your own comments" });
  }

  return comment;
});
