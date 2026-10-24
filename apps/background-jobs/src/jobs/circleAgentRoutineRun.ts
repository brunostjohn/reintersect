import { runCircleAgentRoutine } from "#circleAgent/routines/run";
import { CircleAgentRoutineRunDefinition } from "#jobDefinitions/circleAgentRoutineRun";
import { implementJob } from "#lib/jobs/index";

export const CircleAgentRoutineRun = implementJob(CircleAgentRoutineRunDefinition, {
  run: runCircleAgentRoutine,
});
