import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import { promotesChatConversation } from "@reintersect/database/circleChat";
import { buildSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { hasTeamAccessBySession, type SessionCtx } from "#helpers/index";
import { advancesActivity } from "#mutations/activity";
import { touchConversation } from "#mutations/circleChat/participants";
import {
  insertLegacyStreamEntry,
  promoteLockedChatConversation,
} from "#mutations/circleChat/surface";
import { advanceTeamHead } from "#mutations/circleState";
import { rejectStagedMessage } from "#mutations/stagedMessages";
import {
  type AdjustPostCountsOptions,
  adjustPostCounts,
  ensurePostCounts,
} from "#mutations/turnState";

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

  yield* rejectStagedMessage(parentComment);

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
        kind: "reply",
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

export const removeFromPostCounts = Effect.fn("comment.removeFromPostCounts.client")(function* (
  options: Omit<AdjustPostCountsOptions, "activityAt">,
) {
  const ensured = yield* ensurePostCounts(options.postId);
  const counts = yield* ensured;

  yield* adjustPostCounts({ ...options, activityAt: counts.updatedAt });
});

interface InsertReplyEventRowsOptions {
  id: string;
  postId: string;
  teamId: string;
  content: ReadonlyJSONValue;
  repliesToId?: string;
  replyToMessageId?: string;
  createdAt: number;
  eventId: string;
  authorId: string;
  triggeredByMemberId: string | null;
  internal?: boolean;
  streamEntry: "whenSurfaceActive" | "byCaller";
}

export const insertReplyEventRows = Effect.fn("comment.insertReplyEventRows.client")(function* ({
  id,
  postId,
  teamId,
  content,
  repliesToId,
  replyToMessageId,
  createdAt,
  eventId,
  authorId,
  triggeredByMemberId,
  internal,
  streamEntry,
}: InsertReplyEventRowsOptions) {
  const tx = yield* TransactionService;

  yield* ensurePostCounts(postId);
  yield* tx.mutate.teamMessageBoardPostComment.insert({
    id,
    content,
    postId,
    teamId,
    replyToMessageId: replyToMessageId ?? null,
    filing: "explicit",
    createdAt,
    updatedAt: createdAt,
    authorId,
    repliesToId,
    triggeredByMemberId,
    internal: internal ?? false,
    uploadStaged: false,
  });

  return yield* placeReplyEventRows({
    id,
    postId,
    teamId,
    repliesToId,
    createdAt,
    eventId,
    authorId,
    internal,
    streamEntry,
  });
});

type PlaceReplyEventRowsOptions = Omit<
  InsertReplyEventRowsOptions,
  "content" | "replyToMessageId" | "triggeredByMemberId"
>;

export const placeReplyEventRows = Effect.fn("comment.placeReplyEventRows.client")(function* ({
  id,
  postId,
  teamId,
  repliesToId,
  createdAt,
  eventId,
  authorId,
  internal,
  streamEntry,
}: PlaceReplyEventRowsOptions) {
  const tx = yield* TransactionService;

  const placement = yield* computeEventPlacement({ eventId, rootPostId: postId, repliesToId });

  yield* tx.mutate.teamMessageBoardPostEvent.insert({
    id: eventId,
    kind: "reply",
    rootPostId: postId,
    parentId: placement.parentId,
    sortPath: placement.sortPath,
    replyId: id,
  });

  yield* tx.mutate.teamMessageBoardActivity.insert({
    id: eventId,
    createdAt,
    teamId,
    postId,
    replyId: id,
    actorId: authorId,
  });
  yield* touchConversation({ postId, teamId, messages: [{ authorId, createdAt }] }).pipe(
    Effect.unless(() => internal === true),
  );

  const unpromotedChatPost = yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", postId).one())
    .pipe(
      Effect.map((post) =>
        Option.fromNullable(post).pipe(
          Option.filter((row) => promotesChatConversation(row, authorId)),
        ),
      ),
    );

  yield* Effect.transposeMapOption(unpromotedChatPost, (post) =>
    promoteLockedChatConversation({ post, eventId, createdAt, promotedByMemberId: authorId }),
  );
  yield* insertLegacyStreamEntry({ teamId, messageId: id, eventId, createdAt }).pipe(
    Effect.when(() => streamEntry === "whenSurfaceActive"),
  );

  return placement;
});

interface AdvanceReplyActivityOptions {
  postId: string;
  teamId: string;
  eventId: string;
  mintedParent: boolean;
}

export const advanceReplyActivity = Effect.fn("comment.advanceReplyActivity.client")(function* ({
  postId,
  teamId,
  eventId,
  mintedParent,
}: AdvanceReplyActivityOptions) {
  const tx = yield* TransactionService;

  yield* adjustPostCounts({
    postId,
    commentDelta: 1,
    eventDelta: mintedParent ? 2 : 1,
  });

  const feedEvent = yield* tx
    .run(builder.teamMessageBoardEvent.where("postId", "=", postId).one())
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.transposeMapOption(
    Option.filter(feedEvent, (event) => advancesActivity(event.activitySortPath, eventId)),
    (event) => tx.mutate.teamMessageBoardEvent.update({ id: event.id, activitySortPath: eventId }),
  );
  yield* advanceTeamHead({ teamId, activityId: eventId });
});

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
        hasUnreadActivity: false,
      }),
    onSome: (existing) => {
      if (existing.notificationPreference !== "default") return Effect.void;

      return tx.mutate.teamMessageBoardPostSubscriber.update({
        id: existing.id,
        notificationPreference: "following",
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
        }),
      onSome: () => Effect.void,
    });
  },
);

interface AssertCommentOwnershipOptions {
  comment: { authorId: string };
  ctx: SessionCtx;
}

export const assertCommentOwnership = ({ comment, ctx }: AssertCommentOwnershipOptions) =>
  Effect.fail(new NotAllowedException({ message: "You can only modify your own comments" })).pipe(
    Effect.when(() => comment.authorId !== ctx.memberId),
  );

interface AssertCommentDeletableOptions {
  comment: { authorId: string; triggeredByMemberId: string | null };
  post: { teamId: string };
  ctx: SessionCtx;
}

export const assertCommentDeletable = Effect.fn("comment.assertDeletable.client")(function* ({
  comment,
  post,
  ctx,
}: AssertCommentDeletableOptions) {
  const tx = yield* TransactionService;

  if (comment.authorId === ctx.memberId) return;
  if (comment.authorId === CIRCLE_AGENT_ACTOR_ID && comment.triggeredByMemberId === ctx.memberId) {
    return;
  }

  const circleMembers = builder.teamMember.where("teamId", "=", post.teamId);
  const moderator = yield* tx.run(hasTeamAccessBySession(ctx, "admin")(circleMembers).one());

  if (moderator === undefined) {
    return yield* new NotAllowedException({
      message: "Only the author or a circle admin can delete this reply",
    });
  }
});
