import { CircleAgentRoutineRunPayload } from "#circleAgent/routines/types";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleAgentRoutineRunDefinition = defineJob({
  id: "circle-agent-routine-run",
  payload: CircleAgentRoutineRunPayload,
});
