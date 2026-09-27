import { describe, expect, it } from "@effect/vitest";
import {
  AddJobError,
  BackgroundJobs,
  VIDEO_INGEST_JOB_OPTIONS,
} from "@reintersect/background-jobs";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Effect, Exit, Layer, Option } from "effect";
import { isVideoUpload, scheduleVideoIngest } from "#videoIngest";

const FailingBackgroundJobsLayer = Layer.succeed(BackgroundJobs, (() =>
  Effect.fail(
    new AddJobError({ jobId: "ingest-video-to-mux", originalError: Option.none() }),
  )) as unknown as BackgroundJobs);

describe("video ingest scheduling", () => {
  it.effect(
    "schedules an ingest deduplicated by the upload id",
    Effect.fn(function* () {
      const bgJobs = yield* BackgroundJobsTest;

      yield* scheduleVideoIngest("file_1");

      expect(yield* bgJobs.getScheduledJobs).toEqual([
        {
          idempotencyKey: undefined,
          jobId: "ingest-video-to-mux",
          options: {
            ...VIDEO_INGEST_JOB_OPTIONS,
            deduplication: { id: "ingest-video-to-mux:file_1" },
          },
          payload: { fileUploadId: "file_1" },
        },
      ]);
    }, Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect(
    "logs an enqueue failure instead of failing",
    Effect.fn(function* () {
      expect(yield* scheduleVideoIngest("file_1").pipe(Effect.exit)).toStrictEqual(Exit.void);
    }, Effect.provide(FailingBackgroundJobsLayer)),
  );

  it("recognises video mime types only", () => {
    expect(isVideoUpload("video/mp4")).toBe(true);
    expect(isVideoUpload("video/quicktime")).toBe(true);
    expect(isVideoUpload("image/png")).toBe(false);
    expect(isVideoUpload("application/octet-stream")).toBe(false);
  });
});
