import { CircleAgentTurnPayload } from "#circleAgent/turnRunTypes";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleAgentTurnDefinition = defineJob({
  id: "circle-agent-turn",
  payload: CircleAgentTurnPayload,
});
