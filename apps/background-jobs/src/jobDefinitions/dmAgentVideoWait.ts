import {
  DM_AGENT_VIDEO_WAIT_JOB_ID,
  DmAgentVideoWaitPayload,
} from "#dmExtras/agent/videoWaitTypes";
import { defineJob } from "#lib/jobs/defineJob";

export const DmAgentVideoWaitDefinition = defineJob({
  id: DM_AGENT_VIDEO_WAIT_JOB_ID,
  payload: DmAgentVideoWaitPayload,
});
