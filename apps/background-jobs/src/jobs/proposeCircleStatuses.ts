import { Clock, Effect } from "effect";
import { utcDay } from "#circleChat/periodicJobs";
import { runStatusProposals } from "#circleChat/proposals/run";
import { sweepStatusProposals } from "#circleChat/proposals/sweep";
import { ProposeCircleStatusesDefinition } from "#jobDefinitions/proposeCircleStatuses";
import { implementJob } from "#lib/jobs/index";

export const ProposeCircleStatuses = implementJob(ProposeCircleStatusesDefinition, {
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
