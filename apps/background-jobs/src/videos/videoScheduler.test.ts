import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { VideoScheduling } from "./scheduling";
import { VideoSchedulerLive } from "./videoScheduler";

describe("VideoSchedulerLive", () => {
  const TestLayer = VideoSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

  it.effect("queues one ingest per file upload", () =>
    Effect.gen(function* () {
      const scheduler = yield* VideoScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleIngest("file-1");

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "ingest-video-to-mux",
          payload: { fileUploadId: "file-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 5,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
            deduplication: { id: "ingest-video-to-mux:file-1" },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("queues one transcript fetch per file upload and track", () =>
    Effect.gen(function* () {
      const scheduler = yield* VideoScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleTranscriptFetch({ fileUploadId: "file-1", trackId: "track-1" });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "fetch-video-transcript",
          payload: { fileUploadId: "file-1", trackId: "track-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
            deduplication: { id: "video-transcript:file-1:track-1" },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
