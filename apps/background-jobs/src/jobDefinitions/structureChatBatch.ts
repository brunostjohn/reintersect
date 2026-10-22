import { CirclePassPayload } from "#circleChat/jobs/payloads";
import { BATCH_JOB } from "#circleChat/jobs/windows";
import { defineJob } from "#lib/jobs/defineJob";

export const StructureChatBatchDefinition = defineJob({
  id: BATCH_JOB,
  payload: CirclePassPayload,
  concurrency: 4,
});
