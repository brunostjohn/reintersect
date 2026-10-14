import { Effect, Schema } from "effect";
import { releaseWindow, whenWindowDue } from "#circleChat/jobs/pass";
import {
  DM_PAIR_MEMORY_JOB,
  DM_PAIR_MEMORY_WINDOW,
  dmPairMemoryWindowKey,
} from "#dmExtras/constants";
import { runPairMemory } from "#dmExtras/memory/run";
import { DmExtrasScheduling } from "#dmExtras/scheduling";
import { createJob } from "#lib/jobs/index";

export const ExtractDmPairMemory = createJob({
  id: DM_PAIR_MEMORY_JOB,
  payload: Schema.Struct({ pairKey: Schema.String, deadlineAt: Schema.Number }),
  run: Effect.fn("ExtractDmPairMemoryJob.run")(function* ({ pairKey, deadlineAt }) {
    const scheduling = yield* DmExtrasScheduling;

    yield* whenWindowDue({
      key: dmPairMemoryWindowKey(pairKey),
      timing: DM_PAIR_MEMORY_WINDOW,
      deadlineAt,
      digest: runPairMemory(pairKey).pipe(Effect.as(true)),
      reschedule: (window) => scheduling.pairMemory({ pairKey, deadlineAt: window.deadlineAt }),
    });
  }),
  onFinalFailure: ({ pairKey, deadlineAt }) =>
    releaseWindow({ key: dmPairMemoryWindowKey(pairKey), deadlineAt }),
});
