import { SweepWorkspaceModelPoolsDefinition } from "#jobDefinitions/sweepWorkspaceModelPools";
import { implementJob } from "#lib/jobs/index";
import { sweepWorkspaceModelPools } from "#modelPool/sweep";

export const SweepWorkspaceModelPools = implementJob(SweepWorkspaceModelPoolsDefinition, {
  run: () => sweepWorkspaceModelPools,
});
