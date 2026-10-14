import { releaseBatchWindow, runBatchJob } from "#circleChat/jobs/batch";
import { CirclePassPayload } from "#circleChat/jobs/payloads";
import { BATCH_JOB } from "#circleChat/jobs/windows";
import { createJob } from "#lib/jobs/index";

export const StructureChatBatch = createJob({
  id: BATCH_JOB,
  payload: CirclePassPayload,
  concurrency: 4,
  run: runBatchJob,
  onFinalFailure: releaseBatchWindow,
});
