import type {
  ScheduleCircleAgentTurnOptions,
  ScheduleOpeningPostTurnOptions,
  ScheduleQuestionHintOptions,
  ScheduleReplyAssistanceOptions,
} from "#circleAgent/types";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { looksLikeQuestion } from "@reintersect/effect/questionGrammar";
import { Duration, Effect, Option } from "effect";
import { scheduleAnswerReplyQuestion } from "#agentMemorySync";
import { circleAgentEnabled } from "#circleAgent/flag";

const CIRCLE_AGENT_TURN_RETRY = {
  attempts: 2,
  backoff: { type: "exponential", delay: Duration.toMillis(Duration.seconds(5)), jitter: 0.2 },
} as const;

export const scheduleCircleAgentTurn = Effect.fn("circleAgent.scheduleTurn")(function* (
  payload: ScheduleCircleAgentTurnOptions,
) {
  const schedule = yield* BackgroundJobs;

  const idempotencyKey = Option.match(Option.fromNullable(payload.sourceReplyId), {
    onNone: () => `circle-agent-post-${payload.postId}`,
    onSome: (replyId) => `circle-agent-reply-${replyId}`,
  });

  return yield* schedule("circle-agent-turn", {
    payload,
    idempotencyKey,
    ...CIRCLE_AGENT_TURN_RETRY,
  }).pipe(
    Effect.as(true),
    Effect.catchAll((error) =>
      Effect.logError("Failed to schedule the circle agent turn", {
        cause: error,
        postId: payload.postId,
      }).pipe(Effect.as(false)),
    ),
  );
});

export const scheduleOpeningPostTurn = Effect.fn("circleAgent.scheduleOpeningPostTurn")(function* ({
  trigger,
  member: { memberId, orgId, userId },
  postId,
}: ScheduleOpeningPostTurnOptions) {
  yield* Option.match(trigger, {
    onNone: () => Effect.void,
    onSome: ({ mode, repliesToId }) =>
      scheduleCircleAgentTurn({
        postId,
        sourceReplyId: null,
        triggeredByMemberId: memberId,
        mode,
        repliesToId,
      }).pipe(Effect.whenEffect(circleAgentEnabled({ orgId, userId }))),
  });
});

export const scheduleQuestionHint = ({
  replyId,
  plainText,
  updatedAt,
}: ScheduleQuestionHintOptions) =>
  scheduleAnswerReplyQuestion({ replyId, updatedAt }).pipe(
    Effect.when(() => looksLikeQuestion(plainText)),
  );

export const scheduleReplyAssistance = Effect.fn("circleAgent.scheduleReplyAssistance")(function* ({
  trigger,
  member: { memberId, orgId, userId },
  postId,
  replyId,
  plainText,
  updatedAt,
}: ScheduleReplyAssistanceOptions) {
  const enabled = yield* Effect.if(Option.isSome(trigger), {
    onTrue: () => circleAgentEnabled({ orgId, userId }),
    onFalse: () => Effect.succeed(false),
  });

  return yield* Option.match(
    Option.filter(trigger, () => enabled),
    {
      onNone: () => scheduleQuestionHint({ replyId, plainText, updatedAt }).pipe(Effect.as(false)),
      onSome: ({ mode, repliesToId }) =>
        scheduleCircleAgentTurn({
          postId,
          sourceReplyId: replyId,
          triggeredByMemberId: memberId,
          mode,
          repliesToId,
        }),
    },
  );
});
