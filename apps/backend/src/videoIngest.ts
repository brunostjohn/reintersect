import {
  BackgroundJobs,
  VIDEO_INGEST_JOB_OPTIONS,
  videoIngestDeduplication,
} from "@reintersect/background-jobs";
import { Effect } from "effect";

export const isVideoUpload = (mimeType: string) => mimeType.startsWith("video/");

export const scheduleVideoIngest = Effect.fn("videoIngest.schedule")(function* (
  fileUploadId: string,
) {
  const schedule = yield* BackgroundJobs;

  yield* Effect.annotateCurrentSpan({ fileUploadId });

  yield* schedule("ingest-video-to-mux", {
    payload: { fileUploadId },
    ...VIDEO_INGEST_JOB_OPTIONS,
    deduplication: videoIngestDeduplication(fileUploadId),
  }).pipe(
    Effect.catchTags({
      AddJobError: (cause) =>
        Effect.logError("Failed to schedule video ingest", { cause, fileUploadId }),
      GetQueueError: (cause) =>
        Effect.logError("Failed to schedule video ingest", { cause, fileUploadId }),
    }),
  );
});
