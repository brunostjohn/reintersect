import { CircleRunSteerPayload, RUN_STEER_JOB } from "#circleChat/runSteer/window";
import { defineJob } from "#lib/jobs/defineJob";

export const CircleRunSteerDefinition = defineJob({
  id: RUN_STEER_JOB,
  payload: CircleRunSteerPayload,
});
