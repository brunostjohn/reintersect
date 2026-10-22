import { defineJob } from "#lib/jobs/defineJob";
import { LimitedAgentTurnResumePayload } from "#services/agentTurnResumeScheduling";

export const ResumeLimitedAgentTurnDefinition = defineJob({
  id: "resume-limited-agent-turn",
  payload: LimitedAgentTurnResumePayload,
});
