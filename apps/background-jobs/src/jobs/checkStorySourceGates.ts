import { CheckStorySourceGatesDefinition } from "#jobDefinitions/checkStorySourceGates";
import { implementJob } from "#lib/jobs/index";
import { checkStorySourceGates } from "#stories/regate/check";

export const CheckStorySourceGates = implementJob(CheckStorySourceGatesDefinition, {
  run: () => checkStorySourceGates,
});
