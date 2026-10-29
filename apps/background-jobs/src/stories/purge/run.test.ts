import { describe, expect, it } from "@effect/vitest";
import { Array, Cause, Duration, Effect } from "effect";
import { PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { requeueExhaustedEvidencePurge } from "./run.ts";

const REFS = [{ kind: "chatMessage" as const, id: "purge-requeue-reply" }];

const DOWN = Cause.fail("collab owner unavailable");

describe("requeueExhaustedEvidencePurge", () => {
  it.effect("requeues an exhausted chunk with growing delays, then gives up", () =>
    Effect.gen(function* () {
      yield* requeueExhaustedEvidencePurge({ organizationId: "org-1", refs: REFS }, DOWN);
      yield* requeueExhaustedEvidencePurge(
        { organizationId: "org-1", refs: REFS, requeue: 1 },
        DOWN,
      );
      yield* requeueExhaustedEvidencePurge(
        { organizationId: "org-1", refs: REFS, requeue: 2 },
        DOWN,
      );
      yield* requeueExhaustedEvidencePurge(
        { organizationId: "org-1", refs: REFS, requeue: 3 },
        DOWN,
      );

      const jobs = yield* scheduledStoryJobs(PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload);

      expect(Array.map(jobs, ({ payload, delay }) => [payload.requeue, delay])).toStrictEqual([
        [1, Duration.toMillis(Duration.minutes(30))],
        [2, Duration.toMillis(Duration.hours(2))],
        [3, Duration.toMillis(Duration.hours(8))],
      ]);
      expect(Array.dedupe(Array.map(jobs, ({ idempotencyKey }) => idempotencyKey))).toHaveLength(3);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("keeps the restart key so the requeued doc write reuses its write id", () =>
    Effect.gen(function* () {
      yield* requeueExhaustedEvidencePurge(
        { organizationId: "org-1", refs: REFS, restartKey: "orphans-7" },
        DOWN,
      );

      const jobs = yield* scheduledStoryJobs(PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload);

      expect(Array.map(jobs, ({ payload }) => payload)).toStrictEqual([
        { organizationId: "org-1", refs: REFS, restartKey: "orphans-7", requeue: 1 },
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});
