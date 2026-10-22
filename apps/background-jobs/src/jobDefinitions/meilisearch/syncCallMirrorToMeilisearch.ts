import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SYNC_CALL_MIRROR_JOB_ID = "sync-call-mirror-to-meilisearch";
export const SyncCallMirrorPayload = Schema.Struct({ mirrorId: Schema.String });

export const SyncCallMirrorToMeilisearchDefinition = defineJob({
  id: SYNC_CALL_MIRROR_JOB_ID,
  payload: SyncCallMirrorPayload,
  concurrency: 1,
});
