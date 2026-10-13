import { Clock, Effect, Layer } from "effect";
import {
  MEMORY_POST_EXTRACTION_DELAY_MS,
  MEMORY_POST_EXTRACTION_JOB_OPTIONS,
  memoryPostDeduplication,
} from "#exports/memorySync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { codingSessionExtractionDelay } from "#memory/codingSession/cadence";
import {
  chatImportMemoryKey,
  MEMORY_EXTRACTION_DELAY_MS,
  MEMORY_EXTRACTION_JOB_OPTIONS,
  MEMORY_PROFILE_REFRESH_DELAY_MS,
  MemoryScheduling,
  memoryBackfillKey,
  memoryCallExtractionKey,
  memoryCallMirrorKey,
  memoryClarificationKey,
  memoryDecisionMirrorKey,
  memoryDeduplication,
  memoryProfileDeduplication,
  memoryProfileDeferredDeduplication,
  memoryReinforcementKey,
  memoryThrottleDeduplication,
  type RescheduleConversationExtractionOptions,
  type ScheduleBackfillOptions,
  type ScheduleCallExtractionOptions,
  type ScheduleCallMirrorOptions,
  type ScheduleChatImportMemoryOptions,
  type ScheduleCodingSessionExtractionOptions,
  type ScheduleDecisionMirrorOptions,
  type ScheduleDeferredProfileRefreshOptions,
  type ScheduleDerivedPostLinksOptions,
  type ScheduleIngestedCodingSessionExtractionOptions,
  type ScheduleMemoryClarificationOptions,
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
      attachmentsWaited = false,
      conversationId,
      delayMs,
    }: RescheduleConversationExtractionOptions) {
      yield* schedule("extract-conversation-memories", {
        payload: { attachmentsWaited, conversationId },
        ...MEMORY_EXTRACTION_JOB_OPTIONS,
        delay: delayMs,
        deduplication: memoryDeduplication(`memory-conversation:${conversationId}`, delayMs),
      });
    });

    const scheduleCodingSessionExtraction = Effect.fn("memory.scheduleCodingSessionExtraction")(
      function* ({
        delayMs = MEMORY_EXTRACTION_DELAY_MS,
        organizationId,
        sessionId,
        throttle = false,
      }: ScheduleCodingSessionExtractionOptions) {
        const deduplicationId = `memory-coding-session:${sessionId}`;

        yield* schedule("extract-coding-session-memories", {
          payload: { organizationId, sessionId },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          delay: delayMs,
          deduplication: throttle
            ? memoryThrottleDeduplication(deduplicationId, delayMs)
            : memoryDeduplication(deduplicationId, delayMs),
        });
      },
    );

    return {
      scheduleConversationExtraction: ({ conversationId }) =>
        scheduleExtraction({ conversationId, delayMs: MEMORY_EXTRACTION_DELAY_MS }),
      rescheduleConversationExtraction: scheduleExtraction,
      scheduleProfileRefresh: Effect.fn("memory.scheduleProfileRefresh")(function* ({
        bypassThrottle = false,
        organizationId,
        scopeKey,
      }: ScheduleProfileRefreshOptions) {
        yield* schedule("refresh-memory-profile", {
          payload: { bypassThrottle, organizationId, scopeKey },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          delay: MEMORY_PROFILE_REFRESH_DELAY_MS,
          deduplication: memoryProfileDeduplication({ bypassThrottle, organizationId, scopeKey }),
        });
      }),
      scheduleDeferredProfileRefresh: Effect.fn("memory.scheduleDeferredProfileRefresh")(
        function* ({ delayMs, organizationId, scopeKey }: ScheduleDeferredProfileRefreshOptions) {
          yield* schedule("refresh-memory-profile", {
            payload: { bypassThrottle: false, organizationId, scopeKey },
            ...MEMORY_EXTRACTION_JOB_OPTIONS,
            delay: delayMs,
            deduplication: memoryProfileDeferredDeduplication({
              delayMs,
              organizationId,
              scopeKey,
            }),
          });
        },
      ),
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
      scheduleCodingSessionExtraction,
      scheduleIngestedCodingSessionExtraction: Effect.fn(
        "memory.scheduleIngestedCodingSessionExtraction",
      )(function* ({
        final,
        oldestPendingAt,
        organizationId,
        sessionId,
      }: ScheduleIngestedCodingSessionExtractionOptions) {
        const nowMillis = yield* Clock.currentTimeMillis;
        const { ceilingReached, delayMs } = codingSessionExtractionDelay({
          final,
          nowMillis,
          oldestPendingAt,
        });

        yield* Effect.annotateCurrentSpan({
          "memory.coding_session.delay_ms": delayMs,
          "memory.coding_session.final": final,
          "memory.coding_session.ceiling_reached": ceilingReached,
        });
        yield* scheduleCodingSessionExtraction({
          delayMs,
          organizationId,
          sessionId,
          throttle: ceilingReached,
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
      scheduleCallExtraction: Effect.fn("memory.scheduleCallExtraction")(function* ({
        callId,
        delayMs = 0,
        transcriptVersion,
      }: ScheduleCallExtractionOptions) {
        yield* schedule("extract-call-memories", {
          payload: { callId, transcriptVersion },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          delay: delayMs,
          idempotencyKey: memoryCallExtractionKey({ callId, transcriptVersion }),
          removeOnFail: true,
        });
      }),
      scheduleCallMirror: Effect.fn("memory.scheduleCallMirror")(function* ({
        callId,
        transcriptVersion,
      }: ScheduleCallMirrorOptions) {
        yield* schedule("mirror-call-memory", {
          payload: { callId, transcriptVersion },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          idempotencyKey: memoryCallMirrorKey({ callId, transcriptVersion }),
          removeOnFail: true,
        });
      }),
      scheduleChatImportMemory: Effect.fn("memory.scheduleChatImportMemory")(function* (
        options: ScheduleChatImportMemoryOptions,
      ) {
        yield* schedule("seed-chat-import-memory", {
          payload: { importId: options.importId, startedAtMs: options.startedAtMs },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          idempotencyKey: chatImportMemoryKey(options),
        });
      }),
      scheduleDerivedPostLinks: Effect.fn("memory.scheduleDerivedPostLinks")(function* ({
        postId,
      }: ScheduleDerivedPostLinksOptions) {
        yield* schedule("bind-post-links", {
          payload: { postId, derived: true },
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          deduplication: { id: `bind-post-links-derived:${postId}:extraction` },
        });
      }),
      scheduleMemoryClarification: Effect.fn("memory.scheduleMemoryClarification")(function* ({
        candidateMemberIds,
        newHolderMemberId,
        postId,
        question,
        role,
        roleSlug,
      }: ScheduleMemoryClarificationOptions) {
        yield* schedule("memory-clarification", {
          payload: { candidateMemberIds, newHolderMemberId, postId, question, role, roleSlug },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          idempotencyKey: memoryClarificationKey({ postId, roleSlug }),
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
          },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          delay: delayMs,
          idempotencyKey: memoryBackfillKey({ cursor, organizationId, phase, runId }),
        });
      }),
    };
  }),
);
