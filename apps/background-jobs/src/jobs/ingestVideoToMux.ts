import { Effect } from "effect";
import { IngestVideoToMuxDefinition } from "#jobDefinitions/ingestVideoToMux";
import { implementJob } from "#lib/jobs/index";
import { ingestAgentVideo, markIngestErrored } from "#videos/ingest";

export const IngestVideoToMux = implementJob(IngestVideoToMuxDefinition, {
  run: Effect.fn("IngestVideoToMuxJob.run")(function* ({ fileUploadId }) {
    yield* Effect.annotateCurrentSpan({ fileUploadId });

    yield* ingestAgentVideo(fileUploadId);
  }),
  onFinalFailure: Effect.fn("IngestVideoToMuxJob.onFinalFailure")(function* ({ fileUploadId }) {
    yield* markIngestErrored(fileUploadId);
  }),
});
