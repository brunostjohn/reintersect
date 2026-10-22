import { Clock, Effect } from "effect";
import { scanCircleChatPromises } from "#dmExtras/promises/circleChat";
import { sweepDmExtras } from "#dmExtras/sweep";
import { SweepDmExtrasDefinition } from "#jobDefinitions/sweepDmExtras";
import { implementJob } from "#lib/jobs/index";

export const SweepDmExtras = implementJob(SweepDmExtrasDefinition, {
  run: Effect.fn("SweepDmExtrasJob.run")(function* () {
    const nowMs = yield* Clock.currentTimeMillis;

    yield* sweepDmExtras;
    yield* scanCircleChatPromises(nowMs);
  }),
});
