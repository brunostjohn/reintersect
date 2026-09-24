import { BackgroundJobs } from "@reintersect/background-jobs";
import { traceIdOf } from "@reintersect/background-jobs/ai";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AgentMessageFeedbackRating, Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService, PosthogService } from "@reintersect/effect/services";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { aiClientMutators } from "@reintersect/zero/mutations";
import { Config, Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

const SURVEY_RESPONSE_BY_RATING: Record<AgentMessageFeedbackRating, "1" | "2"> = {
  Up: "1",
  Down: "2",
};

const feedbackSurveyId = Config.option(Schema.Config("POSTHOG_AI_FEEDBACK_SURVEY_ID", Schema.UUID));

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

interface FeedbackSurveyOptions {
  readonly ctx: FeedbackContext;
  readonly traceId: string;
  readonly conversationId: string;
  readonly assistantMessageId: string;
  readonly feedbackId: string;
  readonly rating: AgentMessageFeedbackRating;
  readonly reason: string | null;
}

const captureFeedbackSurvey = Effect.fn("ai.feedback.captureSurvey")(
  function* ({
    ctx,
    traceId,
    conversationId,
    assistantMessageId,
    feedbackId,
    rating,
    reason,
  }: FeedbackSurveyOptions) {
    const posthog = yield* PosthogService;
    const surveyId = yield* feedbackSurveyId;

    yield* Option.match(surveyId, {
      onNone: () => Effect.void,
      onSome: ($survey_id) =>
        posthog.capture({
          distinctId: ctx.userId,
          event: "survey sent",
          groups: { organization: ctx.orgId },
          properties: {
            $survey_id,
            $survey_submission_id: feedbackId,
            $survey_completed: true,
            $survey_response: SURVEY_RESPONSE_BY_RATING[rating],
            ...(reason === null ? {} : { $survey_response_1: reason }),
            $ai_trace_id: traceId,
            $ai_session_id: conversationId,
            conversation_id: conversationId,
            message_id: assistantMessageId,
            member_id: ctx.memberId,
            workspace_id: ctx.orgId,
          },
        }),
    });
  },
  logAndIgnoreFailure({ label: "AI feedback survey capture failed" }),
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
      const schedule = yield* BackgroundJobs;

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
          has_reason: reason !== null,
          ...traceProperties(traceId),
        }),
      );
      yield* defer(
        schedule("learn-answer-style", {
          payload: { feedbackId: id },
          deduplication: { id: `learn-answer-style:${id}` },
        }),
      ).pipe(Effect.when(() => rating === "Down" && reason !== null));
      yield* Option.match(traceId, {
        onNone: () => Effect.void,
        onSome: (trace) =>
          defer(
            captureFeedbackSurvey({
              ctx,
              traceId: trace,
              conversationId,
              assistantMessageId,
              feedbackId: id,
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
