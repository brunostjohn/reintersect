import { NarrowSourceMemoriesDefinition } from "#jobDefinitions/narrowSourceMemories";
import { implementJob } from "#lib/jobs/index";
import { logNarrowingFailure, narrowSourceMemories } from "#memory/sourceNarrowing/run";

export const NarrowSourceMemories = implementJob(NarrowSourceMemoriesDefinition, {
  run: narrowSourceMemories,
  onFinalFailure: logNarrowingFailure,
});
