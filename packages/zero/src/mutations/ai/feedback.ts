import { TransactionService } from "@reintersect/effect/clientServices";
import { AgentMessageFeedbackRating, Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { reactableAgentConversationById } from "#helpers/index";

export const aiFeedbackClientMutators = {
  setMessageFeedback: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      conversationId: Cuid2Schema,
      assistantMessageId: Cuid2Schema,
      rating: AgentMessageFeedbackRating,
      reason: Schema.NullOr(Schema.Trim.pipe(Schema.nonEmptyString())),
    }),
    Effect.fn("ai.setMessageFeedback.client")(function* ({
      args: { id, conversationId, assistantMessageId, rating, reason },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("conversationId", "=", conversationId)
            .where("assistantMessageId", "=", assistantMessageId)
            .whereExists(
              "conversation",
              reactableAgentConversationById({ memberId }, conversationId),
              { scalar: true },
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx.run(
        builder.memberAgentConversationMessageFeedback
          .where("assistantMessageId", "=", assistantMessageId)
          .where("memberId", "=", memberId)
          .one(),
      );

      if (existing) {
        yield* tx.mutate.memberAgentConversationMessageFeedback.update({
          id: existing.id,
          rating,
          reason,
          updatedAt: now,
        });

        return;
      }

      yield* tx.mutate.memberAgentConversationMessageFeedback.insert({
        id,
        memberId,
        assistantMessageId,
        rating,
        reason,
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),

  clearMessageFeedback: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.clearMessageFeedback.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.memberAgentConversationMessageFeedback
            .where("id", "=", id)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversationMessageFeedback.delete({ id });
    }),
  ),
};
