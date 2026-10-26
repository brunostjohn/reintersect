import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { clearReconnectedModelAccounts } from "#activity/modelAccounts";
import { SweepWorkspaceModelPoolsDefinition } from "#jobDefinitions/sweepWorkspaceModelPools";
import { implementJob } from "#lib/jobs/index";
import { sweepWorkspaceModelPools } from "#modelPool/sweep";

export const SweepWorkspaceModelPools = implementJob(SweepWorkspaceModelPoolsDefinition, {
  run: () =>
    clearReconnectedModelAccounts.pipe(
      logAndIgnoreFailure({ label: "SweepWorkspaceModelPoolsJob.clearReconnected" }),
      Effect.andThen(() => sweepWorkspaceModelPools),
    ),
});
