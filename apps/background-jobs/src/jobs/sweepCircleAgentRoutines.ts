import { sweepCircleAgentRoutines } from "#circleAgent/routines/sweep";
import { SweepCircleAgentRoutinesDefinition } from "#jobDefinitions/sweepCircleAgentRoutines";
import { implementJob } from "#lib/jobs/index";

export const SweepCircleAgentRoutines = implementJob(SweepCircleAgentRoutinesDefinition, {
  run: () => sweepCircleAgentRoutines,
});
