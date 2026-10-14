import { Schema } from "effect";
import { runStructuringSweep } from "#circleChat/jobs/sweep";
import { SWEEP_JOB } from "#circleChat/jobs/windows";
import { createJob } from "#lib/jobs/index";

export const SweepChatStructuring = createJob({
  id: SWEEP_JOB,
  payload: Schema.Struct({}),
  concurrency: 1,
  run: () => runStructuringSweep,
});
