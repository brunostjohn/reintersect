import { TransactionService } from "@reintersect/effect/clientServices";
import { activitySubjectKey, Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { writableAgentConversationById } from "#helpers/index";
import { clearActivityItemOnAct } from "#mutations/activityItem";

export const REVIEW_COMMENT_LIMIT = 100;
export const REVIEW_COMMENT_BODY_MAX_LENGTH = 4000;
export const REVIEW_COMMENT_EXCERPT_MAX_LINES = 200;
export const REVIEW_COMMENT_EXCERPT_LINE_MAX_LENGTH = 2000;

const REVIEW_COMMENT_PATH_MAX_LENGTH = 4096;

const ReviewCommentBodySchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(REVIEW_COMMENT_BODY_MAX_LENGTH),
);

const ReviewCommentLineSchema = Schema.Number.pipe(Schema.int(), Schema.nonNegative());

const AddReviewCommentArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  conversationId: Cuid2Schema,
  path: Schema.String.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(REVIEW_COMMENT_PATH_MAX_LENGTH),
  ),
  side: Schema.Literal("additions", "deletions"),
  startLine: ReviewCommentLineSchema,
  endLine: ReviewCommentLineSchema,
  excerpt: Schema.Array(
    Schema.String.pipe(Schema.maxLength(REVIEW_COMMENT_EXCERPT_LINE_MAX_LENGTH)),
  ).pipe(Schema.maxItems(REVIEW_COMMENT_EXCERPT_MAX_LINES)),
  body: ReviewCommentBodySchema,
});

const EditReviewCommentArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  body: ReviewCommentBodySchema,
});

const RemoveReviewCommentsArgsSchema = Schema.Struct({
  ids: Schema.Array(Cuid2Schema).pipe(Schema.maxItems(REVIEW_COMMENT_LIMIT)),
});

const ownedReviewComment = (memberId: string, id: string) =>
  builder.memberAgentConversationReviewComment
    .where("id", "=", id)
    .where("memberId", "=", memberId)
    .one();

export const reviewCommentClientMutators = {
  add: defineEffectMutator(
    AddReviewCommentArgsSchema,
    Effect.fn("reviewComment.add.client")(function* ({
      args: { id, conversationId, path, side, startLine, endLine, excerpt, body },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversationReviewComment.where("id", "=", id).one(),
      );

      if (existing) return;

      const conversation = yield* tx.run(
        writableAgentConversationById(ctx, conversationId)(builder.memberAgentConversation).one(),
      );

      if (conversation === undefined) {
        return yield* new NotAllowedException({
          message: "You can't comment on changes in this conversation.",
        });
      }

      const comments = yield* tx.run(
        builder.memberAgentConversationReviewComment
          .where("memberId", "=", ctx.memberId)
          .where("conversationId", "=", conversationId),
      );

      yield* Effect.fail(
        new NotAllowedException({
          message: `You can keep up to ${REVIEW_COMMENT_LIMIT} unsent comments here.`,
        }),
      ).pipe(Effect.when(() => comments.length >= REVIEW_COMMENT_LIMIT));

      yield* tx.mutate.memberAgentConversationReviewComment.insert({
        id,
        memberId: ctx.memberId,
        conversationId,
        path,
        side,
        startLine,
        endLine: Math.max(startLine, endLine),
        excerpt: [...excerpt],
        body,
        createdAt: now,
        updatedAt: now,
      });
      yield* clearActivityItemOnAct({
        memberId: ctx.memberId,
        subjectKey: activitySubjectKey("agentChat", conversationId),
        act: "review",
      });
    }),
  ),

  edit: defineEffectMutator(
    EditReviewCommentArgsSchema,
    Effect.fn("reviewComment.edit.client")(function* ({ args: { id, body }, ctx: { memberId } }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const comment = yield* tx.run(ownedReviewComment(memberId, id));

      if (comment === undefined) return;

      yield* tx.mutate.memberAgentConversationReviewComment.update({ id, body, updatedAt: now });
    }),
  ),

  remove: defineEffectMutator(
    RemoveReviewCommentsArgsSchema,
    Effect.fn("reviewComment.remove.client")(function* ({ args: { ids }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      yield* Effect.forEach(
        ids,
        (id) =>
          tx
            .run(ownedReviewComment(memberId, id))
            .pipe(
              Effect.flatMap((comment) =>
                comment === undefined
                  ? Effect.void
                  : tx.mutate.memberAgentConversationReviewComment.delete({ id }),
              ),
            ),
        { discard: true },
      );
    }),
  ),
};
