import { Effect } from "effect";
import { DetectStoryThemesDefinition } from "#jobDefinitions/detectStoryThemes";
import { implementJob } from "#lib/jobs/index";
import { storiesJobsEnabled } from "#stories/config";
import { detectStoryRoom, fanOutStoryDetection } from "#stories/jobs/detect";
import {
  deferDetection,
  detectionBudgetOf,
  storyRoomBusy,
  withStoryRoomBudget,
} from "#stories/jobs/limits";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

export const DetectStoryThemes = implementJob(DetectStoryThemesDefinition, {
  run: Effect.fn("DetectStoryThemesJob.run")(function* ({ organizationId, roomKey, trigger }) {
    const enabled = yield* storiesJobsEnabled;

    if (!enabled) {
      return yield* Effect.logInfo("Stories jobs are off; skipped story detection", { trigger });
    }

    if (organizationId === undefined) return yield* fanOutStoryDetection(trigger);

    const room = { organizationId, roomKey: roomKey ?? STORY_UNIT_WORKSPACE_ROOM };
    const busy = yield* storyRoomBusy(room.organizationId, room.roomKey);

    if (busy) return yield* deferDetection({ ...room, trigger });

    yield* detectStoryRoom({ ...room, trigger }).pipe(
      withStoryRoomBudget({ job: "detect", ...room, budget: detectionBudgetOf(trigger) }),
    );
  }),
});
