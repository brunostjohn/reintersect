import { RecordStoryMemoryDefinition } from "#jobDefinitions/recordStoryMemory";
import { implementJob } from "#lib/jobs/index";
import { logStoryMemoryFailure, runStoryMemoryJob } from "#stories/memory/run";

export const RecordStoryMemory = implementJob(RecordStoryMemoryDefinition, {
  run: runStoryMemoryJob,
  onFinalFailure: logStoryMemoryFailure,
});
