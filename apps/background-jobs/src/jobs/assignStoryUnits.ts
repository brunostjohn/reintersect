import { Effect } from "effect";
import { AssignStoryUnitsDefinition } from "#jobDefinitions/assignStoryUnits";
import { implementJob } from "#lib/jobs/index";
import { runAssignCascade } from "#stories/assign/cascade";
import { storiesJobsEnabled } from "#stories/config";
import { applyCascadeOutcome } from "#stories/jobs/assign";

export const AssignStoryUnits = implementJob(AssignStoryUnitsDefinition, {
  run: Effect.fn("AssignStoryUnitsJob.run")(function* (payload) {
    const enabled = yield* storiesJobsEnabled;

    if (!enabled) {
      return yield* Effect.logInfo("Stories jobs are off; skipped a story assignment", {
        organizationId: payload.organizationId,
        roomKey: payload.roomKey,
      });
    }

    const outcome = yield* runAssignCascade(payload);

    yield* applyCascadeOutcome({
      organizationId: payload.organizationId,
      roomKey: payload.roomKey,
      outcome,
    });
  }),
});
