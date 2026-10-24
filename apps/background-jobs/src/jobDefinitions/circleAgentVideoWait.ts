import {
  CIRCLE_AGENT_VIDEO_WAIT_JOB_ID,
  CircleAgentVideoWaitPayload,
} from "#circleAgent/videoWaitTypes";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleAgentVideoWaitDefinition = defineJob({
  id: CIRCLE_AGENT_VIDEO_WAIT_JOB_ID,
  payload: CircleAgentVideoWaitPayload,
});
