import type { ScheduleTranscriptFetchOptions } from "./scheduling";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  VIDEO_INGEST_JOB_OPTIONS,
  VIDEO_TRANSCRIPT_JOB_OPTIONS,
  videoIngestDeduplication,
  videoTranscriptDeduplication,
} from "#exports/videoIngest";
import { VideoScheduling } from "./scheduling";

export const VideoSchedulerLive = Layer.effect(
  VideoScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleIngest: Effect.fn("videos.scheduleIngest")(function* (fileUploadId: string) {
        yield* schedule("ingest-video-to-mux", {
          payload: { fileUploadId },
          ...VIDEO_INGEST_JOB_OPTIONS,
          deduplication: videoIngestDeduplication(fileUploadId),
        });
      }),
      scheduleTranscriptFetch: Effect.fn("videos.scheduleTranscriptFetch")(function* ({
        fileUploadId,
        trackId,
      }: ScheduleTranscriptFetchOptions) {
        yield* schedule("fetch-video-transcript", {
          payload: { fileUploadId, trackId },
          ...VIDEO_TRANSCRIPT_JOB_OPTIONS,
          deduplication: videoTranscriptDeduplication(fileUploadId, trackId),
        });
      }),
    };
  }),
);
