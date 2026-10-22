import { Clock, Duration, Effect } from "effect";
import { runConsolidation } from "#circleChat/consolidate/run";
import { sweepConsolidation } from "#circleChat/consolidate/sweep";
import { utcDay } from "#circleChat/periodicJobs";
import { ConsolidateCircleStructureDefinition } from "#jobDefinitions/consolidateCircleStructure";
import { implementJob } from "#lib/jobs/index";

const DAY_MS = Duration.toMillis(Duration.days(1));

export const ConsolidateCircleStructure = implementJob(ConsolidateCircleStructureDefinition, {
  run: Effect.fn("ConsolidateCircleStructureJob.run")(function* ({ teamId, requestKey, day }) {
    const nowMs = yield* Clock.currentTimeMillis;

    if (teamId === undefined) return yield* sweepConsolidation;

    const consolidatedDay = day ?? utcDay(nowMs - DAY_MS);
    const result = yield* runConsolidation({
      teamId,
      requestKey: requestKey ?? `${teamId}-${consolidatedDay}`,
      day: consolidatedDay,
    });

    yield* Effect.annotateCurrentSpan({ "circle_chat.consolidate.result": result._tag });
  }),
});
