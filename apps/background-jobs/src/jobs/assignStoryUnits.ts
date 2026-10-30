import type { AssignStoryUnitsPayload } from "#stories/jobs/contract";
import { Effect } from "effect";
import { AssignStoryUnitsDefinition } from "#jobDefinitions/assignStoryUnits";
import { implementJob } from "#lib/jobs/index";
import { runAssignCascade } from "#stories/assign/cascade";
import { storiesJobsEnabled } from "#stories/config";
import { applyCascadeOutcome } from "#stories/jobs/assign";
import {
  deferAssignment,
  holdStoryRoom,
  STORY_ASSIGN_JOB_BUDGET,
  withStoryRoomBudget,
} from "#stories/jobs/limits";

const assignHeldRoom = Effect.fn("AssignStoryUnitsJob.assignHeldRoom")(
  function* (payload: typeof AssignStoryUnitsPayload.Type) {
    const held = yield* holdStoryRoom(payload.organizationId, payload.roomKey);

    if (!held) return yield* deferAssignment(payload);

    const outcome = yield* runAssignCascade(payload);

    yield* applyCascadeOutcome({
      organizationId: payload.organizationId,
      roomKey: payload.roomKey,
      outcome,
    });
  },
  Effect.scoped,
  (run, { organizationId, roomKey }) =>
    run.pipe(
      withStoryRoomBudget({
        job: "assign",
        organizationId,
        roomKey,
        budget: STORY_ASSIGN_JOB_BUDGET,
      }),
    ),
);

export const AssignStoryUnits = implementJob(AssignStoryUnitsDefinition, {
  run: Effect.fn("AssignStoryUnitsJob.run")(function* (payload) {
    const enabled = yield* storiesJobsEnabled;

    if (!enabled) {
      return yield* Effect.logInfo("Stories jobs are off; skipped a story assignment", {
        organizationId: payload.organizationId,
        roomKey: payload.roomKey,
      });
    }

    yield* assignHeldRoom(payload);
  }),
});
