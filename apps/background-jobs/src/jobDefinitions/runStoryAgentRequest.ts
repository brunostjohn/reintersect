import { defineJob } from "#lib/jobs/defineJob";
import { RUN_STORY_AGENT_REQUEST_JOB, RunStoryAgentRequestPayload } from "#stories/jobs/contract";

export const RunStoryAgentRequestDefinition = defineJob({
  id: RUN_STORY_AGENT_REQUEST_JOB,
  payload: RunStoryAgentRequestPayload,
  concurrency: 6,
});
