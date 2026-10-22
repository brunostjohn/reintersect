import { Cuid2Schema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const INGEST_VIDEO_CONCURRENCY = 2;

export const IngestVideoToMuxDefinition = defineJob({
  id: "ingest-video-to-mux",
  concurrency: INGEST_VIDEO_CONCURRENCY,
  payload: Schema.Struct({ fileUploadId: Cuid2Schema }),
});
