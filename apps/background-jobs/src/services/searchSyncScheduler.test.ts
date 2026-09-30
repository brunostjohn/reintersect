import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Effect, Layer } from "effect";
import { SearchSyncScheduler } from "./searchSync";
import { SearchSyncSchedulerLive } from "./searchSyncScheduler";

describe("SearchSyncScheduler", () => {
  const TestLayer = SearchSyncSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

  it.effect("queues a replaceable trailing post reconciliation", () =>
    Effect.gen(function* () {
      const scheduler = yield* SearchSyncScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.schedulePostSync("post-1");

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "sync-post-to-meilisearch",
          payload: { postId: "post-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            delay: 1000,
            deduplication: {
              id: "post:post-1",
              ttl: 900,
              extend: true,
              replace: true,
            },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("deduplicates the decision reconciliation separately from the post", () =>
    Effect.gen(function* () {
      const scheduler = yield* SearchSyncScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.schedulePostDecisionSync("post-1");

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "sync-post-decision-to-meilisearch",
          payload: { postId: "post-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            delay: 1000,
            deduplication: {
              id: "post-decision:post-1",
              ttl: 900,
              extend: true,
              replace: true,
            },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("deduplicates an agent message reconciliation per conversation", () =>
    Effect.gen(function* () {
      const scheduler = yield* SearchSyncScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleAgentConversationMessagesSync("conversation-1");

      expect(yield* backgroundJobs.getScheduledJobs).toMatchObject([
        {
          jobId: "sync-agent-conversation-messages-to-meilisearch",
          payload: { conversationId: "conversation-1" },
          options: { deduplication: { id: "agent-messages:conversation-1" } },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("deduplicates a memory reconciliation per memory", () =>
    Effect.gen(function* () {
      const scheduler = yield* SearchSyncScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleMemorySync("memory-1");

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "sync-memory-to-meilisearch",
          payload: { memoryId: "memory-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            delay: 1000,
            deduplication: {
              id: "memory:memory-1",
              ttl: 900,
              extend: true,
              replace: true,
            },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("deduplicates a call transcript sync per call so the newest version wins", () =>
    Effect.gen(function* () {
      const scheduler = yield* SearchSyncScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleCallTranscriptSync({ callId: "call-1", transcriptVersion: 2 });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "sync-call-transcript-to-meilisearch",
          payload: { callId: "call-1", transcriptVersion: 2 },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            delay: 1000,
            deduplication: {
              id: "call-transcript:call-1",
              ttl: 900,
              extend: true,
              replace: true,
            },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
