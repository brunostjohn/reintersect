import { releaseBatchWindow, runBatchJob } from "#circleChat/jobs/batch";
import { StructureChatBatchDefinition } from "#jobDefinitions/structureChatBatch";
import { implementJob } from "#lib/jobs/index";

export const StructureChatBatch = implementJob(StructureChatBatchDefinition, {
  run: runBatchJob,
  onFinalFailure: releaseBatchWindow,
});
