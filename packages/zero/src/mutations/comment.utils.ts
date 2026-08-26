import { buildSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { inAccessiblePostBySession, type SessionCtx } from "#helpers/index";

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

interface EnsurePostFollowOptions {
  postId: string;
  teamMemberId: string;
  subscriberId: string;
}

export const ensurePostFollow = Effect.fn("comment.ensurePostFollow.client")(function* ({
  postId,
  teamMemberId,
  subscriberId,
}: EnsurePostFollowOptions) {
  const tx = yield* TransactionService;

  const subscriber = yield* tx
    .run(
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .where("teamMemberId", "=", teamMemberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(subscriber, {
    onNone: () =>
      tx.mutate.teamMessageBoardPostSubscriber.insert({
        id: subscriberId,
        postId,
        teamMemberId,
        notificationPreference: "following",
        receiveNotifications: true,
        hasUnreadActivity: false,
      }),
    onSome: (existing) => {
      const notificationPreference =
        existing.notificationPreference ?? (existing.receiveNotifications ? "following" : "muted");

      if (existing.notificationPreference === "muted" && !existing.receiveNotifications) {
        return Effect.void;
      }
      if (notificationPreference === "muted") {
        return tx.mutate.teamMessageBoardPostSubscriber.update({
          id: existing.id,
          notificationPreference,
          receiveNotifications: false,
        });
      }
      if (existing.notificationPreference === "following" && existing.receiveNotifications) {
        return Effect.void;
      }

      return tx.mutate.teamMessageBoardPostSubscriber.update({
        id: existing.id,
        notificationPreference: "following",
        receiveNotifications: true,
      });
    },
  });
});

interface EnsureThreadWatermarkRowOptions {
  rootReplyId: string;
  teamMemberId: string;
  subscriberId: string;
}

export const ensureThreadWatermarkRow = Effect.fn("comment.ensureThreadWatermarkRow.client")(
  function* ({ rootReplyId, teamMemberId, subscriberId }: EnsureThreadWatermarkRowOptions) {
    const tx = yield* TransactionService;

    const subscriber = yield* tx
      .run(
        builder.teamMessageBoardPostCommentThreadSubscriber
          .where("commentId", "=", rootReplyId)
          .where("teamMemberId", "=", teamMemberId)
          .one(),
      )
      .pipe(Effect.map(Option.fromNullable));

    yield* Option.match(subscriber, {
      onNone: () =>
        tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
          id: subscriberId,
          commentId: rootReplyId,
          teamMemberId,
          notificationsMuted: false,
          receiveNotifications: true,
        }),
      onSome: (existing) => {
        const notificationsMuted = existing.notificationsMuted ?? !existing.receiveNotifications;

        if (
          existing.notificationsMuted === notificationsMuted &&
          existing.receiveNotifications === !notificationsMuted
        ) {
          return Effect.void;
        }

        return tx.mutate.teamMessageBoardPostCommentThreadSubscriber.update({
          id: existing.id,
          notificationsMuted,
          receiveNotifications: !notificationsMuted,
        });
      },
    });
  },
);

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
