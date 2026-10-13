import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option, TestClock } from "effect";
import {
  CODING_SESSION_FINAL_DELAY_MS,
  CODING_SESSION_MIN_DELAY_MS,
} from "#memory/codingSession/cadence";
import { MemorySchedulerLive } from "#memory/scheduler";
import {
  MEMORY_PROFILE_REFRESH_INTERVAL_MS,
  MemoryScheduling,
  profileRefreshDeferralMs,
} from "#memory/scheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const CONVERSATION_ID = "conversation-1";
const ORGANIZATION_ID = "organization-1";
const SCOPE_KEY = "member:member-1";
const DECISION_ID = "decision-1";
const POST_ID = "post-1";
const CALL_ID = "call-1";
const SESSION_ID = "session-1";
const RUN_ID = "run-1";
const STREAM_ID = "stream-1";
const USED_AT_MILLIS = Date.UTC(2026, 8, 15, 12);
const OLDEST_PENDING_AT = new Date("2026-10-12T09:00:00.000Z");
const MINUTE_MS = 60_000;

const testLayer = MemorySchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

describe("MemoryScheduling", () => {
  it.effect("debounces a conversation extraction behind one deduplication key", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleConversationExtraction({ conversationId: CONVERSATION_ID });
      const jobs = yield* scheduled.getScheduledJobs;

      expect(jobs).toEqual([
        expect.objectContaining({
          jobId: "extract-conversation-memories",
          payload: { attachmentsWaited: false, conversationId: CONVERSATION_ID },
          idempotencyKey: undefined,
          options: expect.objectContaining({
            attempts: 3,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
            delay: 30_000,
            deduplication: {
              id: `memory-conversation:${CONVERSATION_ID}`,
              ttl: 29_000,
              extend: true,
              replace: true,
            },
          }),
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reschedules immediately without suppressing itself", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.rescheduleConversationExtraction({
        conversationId: CONVERSATION_ID,
        delayMs: 0,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job?.options).toMatchObject({ delay: 0, deduplication: { ttl: 1 } });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("debounces a profile refresh per scope", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleProfileRefresh({
        organizationId: ORGANIZATION_ID,
        scopeKey: SCOPE_KEY,
      });
      const jobs = yield* scheduled.getScheduledJobs;

      expect(jobs).toEqual([
        expect.objectContaining({
          jobId: "refresh-memory-profile",
          payload: { bypassThrottle: false, organizationId: ORGANIZATION_ID, scopeKey: SCOPE_KEY },
          options: expect.objectContaining({
            attempts: 3,
            delay: 120_000,
            deduplication: {
              id: `memory-profile:${ORGANIZATION_ID}:${SCOPE_KEY}`,
              ttl: 115_000,
              extend: true,
              replace: true,
            },
          }),
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("debounces a throttle-bypassing profile refresh under its own key", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleProfileRefresh({
        bypassThrottle: true,
        organizationId: ORGANIZATION_ID,
        scopeKey: SCOPE_KEY,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job?.payload).toStrictEqual({
        bypassThrottle: true,
        organizationId: ORGANIZATION_ID,
        scopeKey: SCOPE_KEY,
      });
      expect(job?.options).toMatchObject({
        delay: 120_000,
        deduplication: { id: `memory-profile-bypass:${ORGANIZATION_ID}:${SCOPE_KEY}` },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("defers a throttled profile refresh once per scope until the interval ends", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleDeferredProfileRefresh({
        delayMs: 90 * MINUTE_MS,
        organizationId: ORGANIZATION_ID,
        scopeKey: SCOPE_KEY,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job).toMatchObject({
        jobId: "refresh-memory-profile",
        payload: { bypassThrottle: false, organizationId: ORGANIZATION_ID, scopeKey: SCOPE_KEY },
      });
      expect(job?.options).toMatchObject({ delay: 90 * MINUTE_MS });
      expect(job?.options.deduplication).toStrictEqual({
        id: `memory-profile-deferred:${ORGANIZATION_ID}:${SCOPE_KEY}`,
        ttl: 90 * MINUTE_MS - 1000,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones the decision mirror on the decision id", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleDecisionMirror({ decisionId: DECISION_ID, postId: POST_ID });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job).toEqual(
        expect.objectContaining({
          jobId: "mirror-decision-memory",
          payload: { decisionId: DECISION_ID, postId: POST_ID },
          idempotencyKey: `memory-decision-${DECISION_ID}`,
        }),
      );
      expect(job?.options).not.toHaveProperty("deduplication");
      expect(job?.options.removeOnFail).toBe(true);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones a reinforcement on the stream and its reason", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleMemoryReinforcement({
        memoryIds: ["memory-1", "memory-2"],
        organizationId: ORGANIZATION_ID,
        reason: "injected",
        streamId: STREAM_ID,
        usedAtMillis: USED_AT_MILLIS,
      });
      yield* scheduling.scheduleMemoryReinforcement({
        memoryIds: ["memory-3"],
        organizationId: ORGANIZATION_ID,
        reason: "searched",
        streamId: STREAM_ID,
        usedAtMillis: USED_AT_MILLIS,
      });
      const jobs = yield* scheduled.getScheduledJobs;

      expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toStrictEqual([
        `memory-reinforce-${STREAM_ID}-injected`,
        `memory-reinforce-${STREAM_ID}-searched`,
      ]);
      expect(jobs[0]).toEqual(
        expect.objectContaining({
          jobId: "reinforce-memories",
          payload: {
            memoryIds: ["memory-1", "memory-2"],
            organizationId: ORGANIZATION_ID,
            reason: "injected",
            usedAtMillis: USED_AT_MILLIS,
          },
        }),
      );
      expect(jobs[0]?.options).toMatchObject({ attempts: 3, removeOnFail: true });
      expect(jobs[0]?.options).not.toHaveProperty("deduplication");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("debounces post extraction for five minutes", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.schedulePostExtraction({ postId: POST_ID });
      const jobs = yield* scheduled.getScheduledJobs;

      expect(jobs).toEqual([
        expect.objectContaining({
          jobId: "extract-post-memories",
          payload: { postId: POST_ID },
          options: expect.objectContaining({
            attempts: 3,
            delay: 300_000,
            deduplication: {
              id: `memory-post:${POST_ID}`,
              ttl: 295_000,
              extend: true,
              replace: true,
            },
          }),
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones a call extraction on the call and its transcript version", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleCallExtraction({ callId: CALL_ID, transcriptVersion: 2 });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job).toEqual(
        expect.objectContaining({
          jobId: "extract-call-memories",
          payload: { callId: CALL_ID, transcriptVersion: 2 },
          idempotencyKey: `memories:${CALL_ID}:2`,
        }),
      );
      expect(job?.options).toMatchObject({ attempts: 3, delay: 0, removeOnFail: true });
      expect(job?.options).not.toHaveProperty("deduplication");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("delays a call extraction when asked", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleCallExtraction({
        callId: CALL_ID,
        delayMs: 30_000,
        transcriptVersion: 2,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job?.idempotencyKey).toBe(`memories:${CALL_ID}:2`);
      expect(job?.options).toMatchObject({ delay: 30_000, removeOnFail: true });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones a call mirror on the call and its transcript version", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleCallMirror({ callId: CALL_ID, transcriptVersion: 3 });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job).toEqual(
        expect.objectContaining({
          jobId: "mirror-call-memory",
          payload: { callId: CALL_ID, transcriptVersion: 3 },
          idempotencyKey: `memory-call-mirror-${CALL_ID}-v3`,
        }),
      );
      expect(job?.options).toMatchObject({
        attempts: 3,
        backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
        removeOnFail: true,
      });
      expect(job?.options).not.toHaveProperty("deduplication");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("debounces a coding session extraction behind one deduplication key", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleCodingSessionExtraction({
        organizationId: ORGANIZATION_ID,
        sessionId: SESSION_ID,
      });
      const jobs = yield* scheduled.getScheduledJobs;

      expect(jobs).toEqual([
        expect.objectContaining({
          jobId: "extract-coding-session-memories",
          payload: { organizationId: ORGANIZATION_ID, sessionId: SESSION_ID },
          idempotencyKey: undefined,
          options: expect.objectContaining({
            attempts: 3,
            delay: 30_000,
            deduplication: {
              id: `memory-coding-session:${SESSION_ID}`,
              ttl: 29_000,
              extend: true,
              replace: true,
            },
          }),
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("debounces an ingested coding session against the hour after its oldest event", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* TestClock.setTime(OLDEST_PENDING_AT.getTime() + 52 * MINUTE_MS);
      yield* scheduling.scheduleIngestedCodingSessionExtraction({
        final: false,
        oldestPendingAt: OLDEST_PENDING_AT,
        organizationId: ORGANIZATION_ID,
        sessionId: SESSION_ID,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job?.options).toMatchObject({
        delay: 8 * MINUTE_MS,
        deduplication: {
          id: `memory-coding-session:${SESSION_ID}`,
          ttl: 8 * MINUTE_MS - 1000,
          extend: true,
          replace: true,
        },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("collapses uploads past the hour onto the pending coding session run", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* TestClock.setTime(OLDEST_PENDING_AT.getTime() + 90 * MINUTE_MS);
      yield* scheduling.scheduleIngestedCodingSessionExtraction({
        final: false,
        oldestPendingAt: OLDEST_PENDING_AT,
        organizationId: ORGANIZATION_ID,
        sessionId: SESSION_ID,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job?.options).toMatchObject({ delay: CODING_SESSION_MIN_DELAY_MS });
      expect(job?.options.deduplication).toStrictEqual({
        id: `memory-coding-session:${SESSION_ID}`,
        ttl: CODING_SESSION_MIN_DELAY_MS - 1000,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("flushes an ending coding session after the short final delay", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* TestClock.setTime(OLDEST_PENDING_AT.getTime() + MINUTE_MS);
      yield* scheduling.scheduleIngestedCodingSessionExtraction({
        final: true,
        oldestPendingAt: OLDEST_PENDING_AT,
        organizationId: ORGANIZATION_ID,
        sessionId: SESSION_ID,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job?.options).toMatchObject({
        delay: CODING_SESSION_FINAL_DELAY_MS,
        deduplication: { id: `memory-coding-session:${SESSION_ID}`, replace: true },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys each Slack memory seed step by its progress and restart", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleChatImportMemory({ importId: "import-1", unitsDone: 0 });
      yield* scheduling.scheduleChatImportMemory({
        importId: "import-1",
        restartKey: "sweep-5",
        startedAtMs: 5,
        unitsDone: 20,
      });
      const jobs = yield* scheduled.getScheduledJobs;

      expect(
        jobs.map(({ idempotencyKey, jobId, payload }) => ({ idempotencyKey, jobId, payload })),
      ).toEqual([
        {
          idempotencyKey: "slack-import-memory-import-1-0",
          jobId: "seed-chat-import-memory",
          payload: { importId: "import-1", startedAtMs: undefined },
        },
        {
          idempotencyKey: "slack-import-memory-import-1-20-sweep-5",
          jobId: "seed-chat-import-memory",
          payload: { importId: "import-1", startedAtMs: 5 },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("starts a backfill run on the decisions phase", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleBackfill({
        includePosts: true,
        organizationId: ORGANIZATION_ID,
        runId: RUN_ID,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job).toEqual(
        expect.objectContaining({
          jobId: "backfill-agent-memory",
          idempotencyKey: `backfill-agent-memory-${ORGANIZATION_ID}-${RUN_ID}-decisions`,
        }),
      );
      expect(job?.payload).toMatchObject({
        cursor: null,
        includePosts: true,
        organizationId: ORGANIZATION_ID,
        phase: "decisions",
        runId: RUN_ID,
        progress: { added: 0, conversations: 0, decisions: 0, posts: 0 },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("gives every backfill continuation its own job id", () =>
    Effect.gen(function* () {
      const scheduling = yield* MemoryScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleBackfill({
        cursor: { at: "2026-09-14T08:00:00.000Z", id: "conversation-9" },
        delayMs: 60_000,
        includePosts: false,
        organizationId: ORGANIZATION_ID,
        phase: "conversations",
        runId: RUN_ID,
      });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job?.idempotencyKey).toBe(
        `backfill-agent-memory-${ORGANIZATION_ID}-${RUN_ID}-conversations-conversation-9`,
      );
      expect(job?.options.delay).toBe(60_000);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("profileRefreshDeferralMs", () => {
  const SUMMARIZED_AT = new Date("2026-10-12T09:00:00.000Z");

  it("refreshes a scope that was never summarized right away", () => {
    expect(
      profileRefreshDeferralMs({ nowMillis: SUMMARIZED_AT.getTime(), summarizedAt: Option.none() }),
    ).toStrictEqual(Option.none());
  });

  it("defers a scope summarized within the interval until the interval ends", () => {
    expect(
      profileRefreshDeferralMs({
        nowMillis: SUMMARIZED_AT.getTime() + 60 * MINUTE_MS,
        summarizedAt: Option.some(SUMMARIZED_AT),
      }),
    ).toStrictEqual(Option.some(MEMORY_PROFILE_REFRESH_INTERVAL_MS - 60 * MINUTE_MS));
  });

  it("refreshes a scope once the interval has passed", () => {
    expect(
      profileRefreshDeferralMs({
        nowMillis: SUMMARIZED_AT.getTime() + MEMORY_PROFILE_REFRESH_INTERVAL_MS,
        summarizedAt: Option.some(SUMMARIZED_AT),
      }),
    ).toStrictEqual(Option.none());
  });
});
