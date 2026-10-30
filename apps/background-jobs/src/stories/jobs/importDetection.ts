import { Duration, Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { DETECT_STORY_THEMES_JOB, STORY_DETECT_JOB_OPTIONS } from "./contract.ts";

const STORY_IMPORT_DETECTION_DELAY = Duration.minutes(15);

export interface RequestImportStoryDetectionOptions {
  readonly organizationId: string;
  readonly importId: string;
}

export const requestImportStoryDetection = Effect.fn("stories.jobs.importDetection.request")(
  function* ({ organizationId, importId }: RequestImportStoryDetectionOptions) {
    const schedule = yield* BackgroundJobs;

    yield* Effect.annotateCurrentSpan({
      "stories.detect.organization_id": organizationId,
      "stories.detect.import_id": importId,
    });
    yield* schedule(DETECT_STORY_THEMES_JOB, {
      payload: { organizationId, roomKey: STORY_UNIT_WORKSPACE_ROOM, trigger: "import" },
      idempotencyKey: `${organizationId}-${STORY_UNIT_WORKSPACE_ROOM}-import-${importId}`,
      delay: Duration.toMillis(STORY_IMPORT_DETECTION_DELAY),
      ...STORY_DETECT_JOB_OPTIONS,
    });
  },
);
