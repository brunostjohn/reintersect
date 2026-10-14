import { Clock, Effect, Schema } from "effect";
import { DM_EXTRAS_SWEEP_JOB } from "#dmExtras/constants";
import { scanCircleChatPromises } from "#dmExtras/promises/circleChat";
import { sweepDmExtras } from "#dmExtras/sweep";
import { createJob } from "#lib/jobs/index";

export const SweepDmExtras = createJob({
  id: DM_EXTRAS_SWEEP_JOB,
  payload: Schema.Struct({}),
  run: Effect.fn("SweepDmExtrasJob.run")(function* () {
    const nowMs = yield* Clock.currentTimeMillis;

    yield* sweepDmExtras;
    yield* scanCircleChatPromises(nowMs);
  }),
  concurrency: 1,
});
