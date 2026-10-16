import { deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import {
  logPlacements,
  personPlacement,
  recordCorrection,
} from "#mutations/circleChat/serverHooks";

interface AdjustPlacedPostOptions {
  readonly postId: string;
  readonly commentDelta: number;
  readonly eventDelta: number;
  readonly now: number;
}

export const adjustPlacedPost = Effect.fn("circleChat.adjustPlacedPost.client")(function* ({
  postId,
  commentDelta,
  eventDelta,
  now,
}: AdjustPlacedPostOptions) {
  const tx = yield* TransactionService;

  const post = yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", postId).one())
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.transposeMapOption(post, (row) =>
    tx.mutate.teamMessageBoardPost.update({
      id: row.id,
      commentCount: Math.max(0, row.commentCount + commentDelta),
      eventCount: Math.max(0, row.eventCount + eventDelta),
      updatedAt: now,
    }),
  );
});

export const removeReplyRows = Effect.fn("circleChat.removeReplyRows.client")(function* (
  messageIds: ReadonlyArray<string>,
) {
  const tx = yield* TransactionService;

  const ids = [...messageIds];
  const events = yield* tx.run(builder.teamMessageBoardPostEvent.where("replyId", "IN", ids));
  const activities = yield* tx.run(builder.teamMessageBoardActivity.where("replyId", "IN", ids));

  yield* Effect.forEach(
    events,
    (event) => tx.mutate.teamMessageBoardPostEvent.delete({ id: event.id }),
    { discard: true },
  );
  yield* Effect.forEach(
    activities,
    (activity) => tx.mutate.teamMessageBoardActivity.delete({ id: activity.id }),
    { discard: true },
  );

  return events;
});

interface RepointServerRowsOptions {
  readonly messageIds: ReadonlyArray<string>;
  readonly toPostId: string | null;
}

export const repointServerRows = Effect.fn("circleChat.repointServerRows")(function* ({
  messageIds,
  toPostId,
}: RepointServerRowsOptions) {
  const tx = yield* TransactionService;

  if (tx.location !== "server" || !Array.isNonEmptyReadonlyArray(messageIds)) return;

  const ids = [...messageIds];
  const polls = yield* tx.run(builder.poll.where("commentId", "IN", ids));
  const contexts = yield* tx.run(builder.referenceContext.where("commentId", "IN", ids));
  const hints = yield* tx.run(builder.postReplyHint.where("replyId", "IN", ids));
  const shares = yield* tx.run(builder.referenceOccurrence.where("replyId", "IN", ids));
  const provenance = yield* tx.run(builder.agentMemoryProvenance.where("replyId", "IN", ids));
  const blocks = yield* tx.run(builder.integrationBlock.where("commentId", "IN", ids));
  const mirrors = yield* tx.run(builder.integrationBlockMirror.where("commentId", "IN", ids));

  yield* Effect.forEach(
    blocks,
    ({ id }) => tx.mutate.integrationBlock.update({ id, postId: toPostId }),
    { discard: true },
  );
  yield* Effect.forEach(
    mirrors,
    ({ id }) => tx.mutate.integrationBlockMirror.update({ id, postId: toPostId }),
    { discard: true },
  );
  yield* Effect.forEach(
    shares,
    ({ id }) => tx.mutate.referenceOccurrence.update({ id, postId: toPostId }),
    { discard: true },
  );
  yield* Effect.forEach(
    provenance,
    ({ id }) => tx.mutate.agentMemoryProvenance.update({ id, postId: toPostId }),
    { discard: true },
  );
  yield* Effect.forEach(
    contexts,
    ({ id }) => tx.mutate.referenceContext.update({ id, postId: toPostId }),
    { discard: true },
  );
  yield* Effect.forEach(
    hints,
    ({ id }) => tx.mutate.postReplyHint.update({ id, postId: toPostId }),
    { discard: true },
  );
  yield* Option.match(Option.fromNullable(toPostId), {
    onNone: () => Effect.void,
    onSome: (postId) =>
      Effect.forEach(polls, ({ id }) => tx.mutate.poll.update({ id, postId }), { discard: true }),
  });
});

export interface UnfileBeforeConversationDeleteOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly actorId: string;
}

export const unfileBeforeConversationDelete = Effect.fn(
  "circleChat.unfileBeforeConversationDelete.client",
)(function* ({ postId, teamId, actorId }: UnfileBeforeConversationDeleteOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const card = yield* tx.run(builder.conversationCard.where("id", "=", postId).one());
  const messages = yield* tx.run(
    builder.teamMessageBoardPostComment.where("postId", "=", postId).whereExists("streamEntry"),
  );
  const ids = Array.map(messages, ({ id }) => id);
  const correctionId = deterministicUlid(now, `delete-conversation:${postId}`);

  yield* recordCorrection({
    id: correctionId,
    teamId,
    kind: "delete_conversation",
    actorId,
    messageIds: ids,
    fromPostId: postId,
    fromPhase: card?.phase ?? null,
    fromStatusId: card?.circleStatusId ?? null,
    cardRevision: card?.revision ?? null,
  }).pipe(Effect.when(() => card !== undefined || Array.isNonEmptyReadonlyArray(ids)));

  if (!Array.isNonEmptyReadonlyArray(ids)) return ids;

  yield* removeReplyRows(ids);
  yield* Effect.forEach(
    messages,
    (message) =>
      tx.mutate.teamMessageBoardPostComment.update({
        id: message.id,
        postId: null,
        filing: "corrected",
        repliesToId: null,
        replyToMessageId: message.replyToMessageId ?? message.repliesToId ?? null,
        updatedAt: now,
      }),
    { discard: true },
  );
  yield* repointServerRows({ messageIds: ids, toPostId: null });
  yield* logPlacements(
    Array.map(ids, (messageId) => ({
      ...personPlacement(correctionId, actorId),
      teamId,
      messageId,
      chosen: null,
      filing: "corrected" as const,
      outcome: "applied" as const,
    })),
  );

  return ids;
});
