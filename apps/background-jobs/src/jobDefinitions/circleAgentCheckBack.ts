import {
  CIRCLE_AGENT_CHECK_BACK_JOB_ID,
  CircleAgentCheckBackPayload,
} from "#circleAgent/checkBackTypes";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleAgentCheckBackDefinition = defineJob({
  id: CIRCLE_AGENT_CHECK_BACK_JOB_ID,
  payload: CircleAgentCheckBackPayload,
});
