import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Duration, Effect, Layer } from "effect";
import {
  CircleAgentScheduling,
  type ScheduleCircleAgentDecisionGatheringOptions,
  type ScheduleCircleAgentPostResourceBindingOptions,
  type ScheduleCircleAgentReplyFollowUpsOptions,
  type ScheduleCircleAgentRunGenerationOptions,
  type ScheduleCircleAgentTurnAfterBusyThreadOptions,
} from "#circleAgent/scheduling";
import { CIRCLE_AGENT_THREAD_RETRY_DELAY } from "#circleAgent/threadLock";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const FOLLOW_UP_RETRY_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export const TURN_RETRY_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

const BIND_POST_RESOURCES_DELAY_MS = 2000;

export const CircleAgentSchedulerLive = Layer.effect(
  CircleAgentScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleRunGeneration: Effect.fn("circleAgent.scheduleRunGeneration")(function* ({
        memberId,
        chatId,
        conversationType,
        modelProvider,
        modelId,
        reasoningEffort,
        streamId,
        unlockId,
        assistantMessageId,
        assistantEventId,
        posthogSessionId,
      }: ScheduleCircleAgentRunGenerationOptions) {
        yield* Effect.annotateCurrentSpan({
          "chat.stream_id": streamId,
          "gen_ai.conversation.id": chatId,
          "gen_ai.provider.name": modelProvider,
          "gen_ai.request.model": modelId,
        });

        yield* schedule("run-generation", {
          payload: {
            memberId,
            chatId,
            conversationType,
            modelProvider,
            modelId,
            streamId,
            reasoningEffort,
            unlockId,
            assistantMessageId,
            assistantEventId,
            posthogSessionId,
          },
          idempotencyKey: streamId,
        });
      }),
      scheduleDecisionGathering: Effect.fn("circleAgent.scheduleDecisionGathering")(function* ({
        decisionRunId,
      }: ScheduleCircleAgentDecisionGatheringOptions) {
        yield* schedule("gather-post-decision", {
          payload: { decisionRunId, anchorReplyId: null },
          idempotencyKey: `${decisionRunId}-gather`,
          ...FOLLOW_UP_RETRY_OPTIONS,
        });
      }),
      scheduleReplyFollowUps: Effect.fn("circleAgent.scheduleReplyFollowUps")(function* ({
        commentId,
        repliesToId,
        mentionedMemberIds,
      }: ScheduleCircleAgentReplyFollowUpsOptions) {
        yield* schedule("sync-comment-to-meilisearch", {
          payload: { commentId },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`comment:${commentId}`),
        });
        yield* schedule("create-comment-notifications", {
          payload: {
            actorId: CIRCLE_AGENT_ACTOR_ID,
            commentId,
            mentionedMemberIds,
            repliesToId: repliesToId ?? undefined,
          },
          idempotencyKey: commentId,
          ...FOLLOW_UP_RETRY_OPTIONS,
        });
      }),
      scheduleBindPostResources: Effect.fn("circleAgent.scheduleBindPostResources")(function* ({
        postId,
      }: ScheduleCircleAgentPostResourceBindingOptions) {
        yield* schedule("bind-post-resources", {
          payload: { postId },
          ...FOLLOW_UP_RETRY_OPTIONS,
          delay: BIND_POST_RESOURCES_DELAY_MS,
          deduplication: {
            id: `bind-post-resources:${postId}`,
            ttl: BIND_POST_RESOURCES_DELAY_MS,
            extend: true,
            replace: true,
          },
        });
      }),
      scheduleTurnAfterBusyThread: Effect.fn("circleAgent.scheduleTurnAfterBusyThread")(function* ({
        payload,
        waitKey,
      }: ScheduleCircleAgentTurnAfterBusyThreadOptions) {
        yield* Effect.annotateCurrentSpan({ "circle_agent.post_id": payload.postId });

        yield* schedule("circle-agent-turn", {
          payload,
          idempotencyKey: waitKey,
          ...TURN_RETRY_OPTIONS,
          delay: Duration.toMillis(CIRCLE_AGENT_THREAD_RETRY_DELAY),
        });
      }),
    };
  }),
);
