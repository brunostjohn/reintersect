import { AMBIENT_JOB, CircleAgentAmbientPayload } from "#circleChat/ambient/window";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleAgentAmbientDefinition = defineJob({
  id: AMBIENT_JOB,
  payload: CircleAgentAmbientPayload,
});
