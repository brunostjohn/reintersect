import { Cuid2Schema } from "@reintersect/effect/schema";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { ingestAgentVideo, markIngestErrored } from "#videos/ingest";

const INGEST_VIDEO_CONCURRENCY = 2;

export const IngestVideoToMux = createJob({
  id: "ingest-video-to-mux",
  concurrency: INGEST_VIDEO_CONCURRENCY,
  payload: Schema.Struct({ fileUploadId: Cuid2Schema }),
  run: Effect.fn("IngestVideoToMuxJob.run")(function* ({ fileUploadId }) {
    yield* Effect.annotateCurrentSpan({ fileUploadId });

    yield* ingestAgentVideo(fileUploadId);
  }),
  onFinalFailure: Effect.fn("IngestVideoToMuxJob.onFinalFailure")(function* ({ fileUploadId }) {
    yield* markIngestErrored(fileUploadId);
  }),
});
