import { sweepCircleAgentWatches } from "#circleAgent/watches/sweep";
import { SweepCircleAgentWatchesDefinition } from "#jobDefinitions/sweepCircleAgentWatches";
import { implementJob } from "#lib/jobs/index";

export const SweepCircleAgentWatches = implementJob(SweepCircleAgentWatchesDefinition, {
  run: () => sweepCircleAgentWatches,
});
