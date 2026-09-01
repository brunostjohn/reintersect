import { traceIdOf } from "@reintersect/background-jobs/ai";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AgentMessageFeedbackRating, Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService, PosthogService } from "@reintersect/effect/services";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { aiClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

const METRIC_VALUE_BY_RATING: Record<AgentMessageFeedbackRating, "up" | "down"> = {
  Up: "up",
  Down: "down",
};

const assistantMessageTraceId = Effect.fn("ai.feedback.traceId")(function* (
  assistantMessageId: string,
) {
  const tx = yield* TransactionService;

  const message = yield* tx.run(
    builder.memberAgentConversationAssistantMessage.where("id", "=", assistantMessageId).one(),
  );

  return Option.flatMap(Option.fromNullable(message), (row) => traceIdOf(row.message));
});

const traceProperties = (traceId: Option.Option<string>) =>
  Option.match(traceId, {
    onNone: () => ({}),
    onSome: ($ai_trace_id) => ({ $ai_trace_id }),
  });

interface FeedbackContext {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

interface TraceFeedbackOptions {
  readonly ctx: FeedbackContext;
  readonly traceId: string;
  readonly conversationId: string;
  readonly assistantMessageId: string;
  readonly rating: AgentMessageFeedbackRating;
  readonly reason: string | null;
}

const captureTraceFeedback = Effect.fn("ai.feedback.captureTrace")(
  function* ({
    ctx,
    traceId,
    conversationId,
    assistantMessageId,
    rating,
    reason,
  }: TraceFeedbackOptions) {
    const posthog = yield* PosthogService;

    const event = (name: "$ai_metric" | "$ai_feedback", properties: Record<string, string>) => ({
      distinctId: ctx.userId,
      event: name,
      groups: { company: ctx.orgId },
      properties: {
        $ai_trace_id: traceId,
        $ai_session_id: conversationId,
        conversation_id: conversationId,
        message_id: assistantMessageId,
        member_id: ctx.memberId,
        workspace_id: ctx.orgId,
        ...properties,
      },
    });

    yield* posthog.capture(
      event("$ai_metric", {
        $ai_metric_name: "rating",
        $ai_metric_value: METRIC_VALUE_BY_RATING[rating],
      }),
    );
    yield* Option.match(Option.fromNullable(reason), {
      onNone: () => Effect.void,
      onSome: (text) => posthog.capture(event("$ai_feedback", { $ai_feedback_text: text })),
    });
  },
  logAndIgnoreFailure({ label: "AI feedback capture failed" }),
);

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

      const traceId = yield* assistantMessageTraceId(assistantMessageId);
      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_feedback", {
          conversation_id: conversationId,
          message_id: assistantMessageId,
          rating,
          ...(reason === null ? {} : { reason }),
          ...traceProperties(traceId),
        }),
      );
      yield* Option.match(traceId, {
        onNone: () => Effect.void,
        onSome: (trace) =>
          defer(
            captureTraceFeedback({
              ctx,
              traceId: trace,
              conversationId,
              assistantMessageId,
              rating,
              reason,
            }),
          ),
      });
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

      const traceId = yield* assistantMessageTraceId(feedback.assistantMessageId);
      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_feedback_cleared", {
          conversation_id: conversationId,
          message_id: feedback.assistantMessageId,
          ...traceProperties(traceId),
        }),
      );
    }),
  ),
};
