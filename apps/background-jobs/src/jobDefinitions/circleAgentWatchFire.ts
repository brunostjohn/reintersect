import { CircleAgentWatchFirePayload } from "#circleAgent/watches/types";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleAgentWatchFireDefinition = defineJob({
  id: "circle-agent-watch-fire",
  payload: CircleAgentWatchFirePayload,
});
