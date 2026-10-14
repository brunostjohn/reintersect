import { Clock, Duration, Effect, Schema } from "effect";
import { runConsolidation } from "#circleChat/consolidate/run";
import { sweepConsolidation } from "#circleChat/consolidate/sweep";
import { utcDay } from "#circleChat/periodicJobs";
import { createJob } from "#lib/jobs/index";

const DAY_MS = Duration.toMillis(Duration.days(1));

export const ConsolidateCircleStructure = createJob({
  id: "consolidate-circle-structure",
  payload: Schema.Struct({
    teamId: Schema.optional(Schema.String),
    requestKey: Schema.optional(Schema.String),
    day: Schema.optional(Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/))),
  }),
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
