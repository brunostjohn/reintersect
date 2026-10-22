import { Cuid2Schema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const FETCH_VIDEO_TRANSCRIPT_CONCURRENCY = 2;

export const FetchVideoTranscriptDefinition = defineJob({
  id: "fetch-video-transcript",
  concurrency: FETCH_VIDEO_TRANSCRIPT_CONCURRENCY,
  payload: Schema.Struct({ fileUploadId: Cuid2Schema, trackId: Schema.String }),
});
