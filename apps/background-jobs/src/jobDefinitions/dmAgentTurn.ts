import { Schema } from "effect";
import { DM_AGENT_TURN_JOB } from "#dmExtras/constants";
import { defineJob } from "#lib/jobs/defineJob";

export const DmAgentTurnDefinition = defineJob({
  id: DM_AGENT_TURN_JOB,
  payload: Schema.Struct({ messageId: Schema.String }),
});
