import { Effect } from "effect";
import { DetectStoryThemesDefinition } from "#jobDefinitions/detectStoryThemes";
import { implementJob } from "#lib/jobs/index";
import { storiesJobsEnabled } from "#stories/config";
import { detectStoryRoom, fanOutStoryDetection } from "#stories/jobs/detect";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

export const DetectStoryThemes = implementJob(DetectStoryThemesDefinition, {
  run: Effect.fn("DetectStoryThemesJob.run")(function* ({ organizationId, roomKey, trigger }) {
    const enabled = yield* storiesJobsEnabled;

    if (!enabled) {
      return yield* Effect.logInfo("Stories jobs are off; skipped story detection", { trigger });
    }

    if (organizationId === undefined) return yield* fanOutStoryDetection(trigger);

    yield* detectStoryRoom({
      organizationId,
      roomKey: roomKey ?? STORY_UNIT_WORKSPACE_ROOM,
      trigger,
    });
  }),
});
