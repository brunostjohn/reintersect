import { Schema } from "effect";
import { SWEEP_JOB } from "#circleChat/jobs/windows";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepChatStructuringDefinition = defineJob({
  id: SWEEP_JOB,
  payload: Schema.Struct({}),
  concurrency: 1,
});
