import {
  CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID,
  CircleAgentUnpromptedTurnPayload,
} from "#circleAgent/unpromptedTypes";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleAgentUnpromptedTurnDefinition = defineJob({
  id: CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID,
  payload: CircleAgentUnpromptedTurnPayload,
});
