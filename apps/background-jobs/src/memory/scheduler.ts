import { Clock, Effect, Layer } from "effect";
import {
  MEMORY_POST_EXTRACTION_DELAY_MS,
  MEMORY_POST_EXTRACTION_JOB_OPTIONS,
  memoryPostDeduplication,
} from "#exports/memorySync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  MEMORY_CONVERSATION_EXTRACTION_DELAY_MS,
  MEMORY_EXTRACTION_JOB_OPTIONS,
  MEMORY_PROFILE_REFRESH_DELAY_MS,
  MemoryScheduling,
  memoryBackfillKey,
  memoryConversationDeduplication,
  memoryDecisionMirrorKey,
  memoryProfileDeduplication,
  memoryReinforcementKey,
  type RescheduleConversationExtractionOptions,
  type ScheduleBackfillOptions,
  type ScheduleDecisionMirrorOptions,
  type ScheduleMemoryReinforcementOptions,
  type SchedulePostExtractionOptions,
  type ScheduleProfileRefreshOptions,
} from "#memory/scheduling";

const NO_PROGRESS = {
  added: 0,
  conversations: 0,
  decisions: 0,
  droppedInvalid: 0,
  failed: 0,
  posts: 0,
  skippedDuplicate: 0,
  superseded: 0,
} as const;

export const MemorySchedulerLive = Layer.effect(
  MemoryScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    const scheduleExtraction = Effect.fn("memory.scheduleConversationExtraction")(function* ({
      conversationId,
      delayMs,
    }: RescheduleConversationExtractionOptions) {
      yield* schedule("extract-conversation-memories", {
        payload: { conversationId },
        ...MEMORY_EXTRACTION_JOB_OPTIONS,
        delay: delayMs,
        deduplication: memoryConversationDeduplication(conversationId, delayMs),
      });
    });

    return {
      scheduleConversationExtraction: ({ conversationId }) =>
        scheduleExtraction({ conversationId, delayMs: MEMORY_CONVERSATION_EXTRACTION_DELAY_MS }),
      rescheduleConversationExtraction: scheduleExtraction,
      scheduleProfileRefresh: Effect.fn("memory.scheduleProfileRefresh")(function* ({
        organizationId,
        scopeKey,
      }: ScheduleProfileRefreshOptions) {
        yield* schedule("refresh-memory-profile", {
          payload: { organizationId, scopeKey },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          delay: MEMORY_PROFILE_REFRESH_DELAY_MS,
          deduplication: memoryProfileDeduplication({ organizationId, scopeKey }),
        });
      }),
      scheduleDecisionMirror: Effect.fn("memory.scheduleDecisionMirror")(function* ({
        decisionId,
        postId,
      }: ScheduleDecisionMirrorOptions) {
        yield* schedule("mirror-decision-memory", {
          payload: { decisionId, postId },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          idempotencyKey: memoryDecisionMirrorKey(decisionId),
          removeOnFail: true,
        });
      }),
      schedulePostExtraction: Effect.fn("memory.schedulePostExtraction")(function* ({
        delayMs = MEMORY_POST_EXTRACTION_DELAY_MS,
        postId,
      }: SchedulePostExtractionOptions) {
        yield* schedule("extract-post-memories", {
          payload: { postId },
          ...MEMORY_POST_EXTRACTION_JOB_OPTIONS,
          delay: delayMs,
          deduplication: memoryPostDeduplication(postId, delayMs),
        });
      }),
      scheduleMemoryReinforcement: Effect.fn("memory.scheduleMemoryReinforcement")(function* ({
        memoryIds,
        organizationId,
        reason,
        streamId,
        usedAtMillis,
      }: ScheduleMemoryReinforcementOptions) {
        yield* schedule("reinforce-memories", {
          payload: { memoryIds, organizationId, reason, usedAtMillis },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          idempotencyKey: memoryReinforcementKey(streamId, reason),
          removeOnFail: true,
        });
      }),
      scheduleBackfill: Effect.fn("memory.scheduleBackfill")(function* ({
        cursor = null,
        delayMs = 0,
        includePosts,
        organizationId,
        phase = "decisions",
        progress,
        runId,
        tokensSpent = 0,
      }: ScheduleBackfillOptions) {
        const startedAtMs = yield* Clock.currentTimeMillis;

        yield* schedule("backfill-agent-memory", {
          payload: {
            cursor,
            includePosts,
            organizationId,
            phase,
            progress: progress ?? { ...NO_PROGRESS, startedAtMs },
            runId,
            tokensSpent,
          },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          delay: delayMs,
          idempotencyKey: memoryBackfillKey({ cursor, organizationId, phase, runId }),
        });
      }),
    };
  }),
);
