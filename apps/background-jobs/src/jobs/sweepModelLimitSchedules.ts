import { SweepModelLimitSchedulesDefinition } from "#jobDefinitions/sweepModelLimitSchedules";
import { implementJob } from "#lib/jobs/index";
import { sweepLimitSchedules } from "#modelWarmup/sweep";

export const SweepModelLimitSchedules = implementJob(SweepModelLimitSchedulesDefinition, {
  run: sweepLimitSchedules,
});
