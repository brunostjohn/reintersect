import { RegateStorySourcesDefinition } from "#jobDefinitions/regateStorySources";
import { implementJob } from "#lib/jobs/index";
import { logRegateFailure, runRegate } from "#stories/regate/run";

export const RegateStorySources = implementJob(RegateStorySourcesDefinition, {
  run: runRegate,
  onFinalFailure: logRegateFailure,
});
