import { TransactionService } from "@reintersect/effect/clientServices";
import { AgentMessageFeedbackRating, Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { aiClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiFeedbackServerMutators = {
  setMessageFeedback: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      conversationId: Cuid2Schema,
      assistantMessageId: Cuid2Schema,
      rating: AgentMessageFeedbackRating,
      reason: Schema.NullOr(Schema.Trim.pipe(Schema.nonEmptyString())),
    }),
    Effect.fn("ai.setMessageFeedback.server")(function* ({
      args: { id, conversationId, assistantMessageId, rating, reason },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      yield* aiClientMutators.setMessageFeedback.effect({
        args: { id, conversationId, assistantMessageId, rating, reason },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_feedback", {
          conversation_id: conversationId,
          message_id: assistantMessageId,
          rating,
          ...(reason === null ? {} : { reason }),
        }),
      );
    }),
  ),

  clearMessageFeedback: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.clearMessageFeedback.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;
      const tx = yield* TransactionService;

      const feedback = yield* tx
        .run(
          builder.memberAgentConversationMessageFeedback
            .where("id", "=", args.id)
            .where("memberId", "=", ctx.memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const { conversationId } = yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("assistantMessageId", "=", feedback.assistantMessageId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* aiClientMutators.clearMessageFeedback.effect({ args, ctx });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_feedback_cleared", {
          conversation_id: conversationId,
          message_id: feedback.assistantMessageId,
        }),
      );
    }),
  ),
};
