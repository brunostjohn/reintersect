import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Effect } from "effect";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload } from "./contract.ts";
import { requestImportStoryDetection } from "./importDetection.ts";
import { scheduledStoryJobs } from "./testFixtures.ts";

const detectJobs = scheduledStoryJobs(DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload);

describe("requestImportStoryDetection", () => {
  it.effect("asks for one delayed workspace detection per import", () =>
    Effect.gen(function* () {
      yield* requestImportStoryDetection({ organizationId: "org-1", importId: "import-1" });
      yield* requestImportStoryDetection({ organizationId: "org-1", importId: "import-1" });
      yield* requestImportStoryDetection({ organizationId: "org-1", importId: "import-2" });

      const jobs = yield* detectJobs;

      expect(jobs[0]).toStrictEqual({
        payload: { organizationId: "org-1", roomKey: "workspace", trigger: "import" },
        idempotencyKey: "org-1-workspace-import-import-1",
        delay: Duration.toMillis(Duration.minutes(15)),
      });
      expect(jobs[1]?.idempotencyKey).toBe(jobs[0]?.idempotencyKey);
      expect(jobs[2]?.idempotencyKey).toBe("org-1-workspace-import-import-2");
      expect(Array.dedupe(Array.map(jobs, ({ idempotencyKey }) => idempotencyKey))).toHaveLength(2);
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );
});
