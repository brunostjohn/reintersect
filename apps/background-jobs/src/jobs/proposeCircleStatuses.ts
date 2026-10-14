import { Clock, Effect, Schema } from "effect";
import { utcDay } from "#circleChat/periodicJobs";
import { runStatusProposals } from "#circleChat/proposals/run";
import { sweepStatusProposals } from "#circleChat/proposals/sweep";
import { createJob } from "#lib/jobs/index";

export const ProposeCircleStatuses = createJob({
  id: "propose-circle-statuses",
  payload: Schema.Struct({
    teamId: Schema.optional(Schema.String),
    requestKey: Schema.optional(Schema.String),
  }),
  run: Effect.fn("ProposeCircleStatusesJob.run")(function* ({ teamId, requestKey }) {
    const nowMs = yield* Clock.currentTimeMillis;

    if (teamId === undefined) return yield* sweepStatusProposals;

    const result = yield* runStatusProposals({
      teamId,
      requestKey: requestKey ?? `${teamId}-${utcDay(nowMs)}`,
    });

    yield* Effect.annotateCurrentSpan({ "circle_chat.proposals.result": result._tag });
  }),
});
