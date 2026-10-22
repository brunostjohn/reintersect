import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SYNC_CALL_TRANSCRIPT_JOB_ID = "sync-call-transcript-to-meilisearch";
export const SyncCallTranscriptPayload = Schema.Struct({
  callId: Schema.String,
  transcriptVersion: Schema.Number,
});

export const SyncCallTranscriptToMeilisearchDefinition = defineJob({
  id: SYNC_CALL_TRANSCRIPT_JOB_ID,
  payload: SyncCallTranscriptPayload,
  concurrency: 1,
});
