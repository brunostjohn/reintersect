import type { StoryWriteTarget } from "#stories/jobs/write";
import { describe, expect, it } from "@effect/vitest";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { guardStoryWrite } from "#stories/jobs/write";
import { StoryScheduling } from "#stories/scheduling";

const RefreshTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const writeJobs = scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

describe("a distill refresh request", () => {
  it.effect(
    "carries its cause to the writer, apart from an ordinary correction in the same minute",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* StoryScheduling;

        yield* seedStory("distill-refresh");
        yield* scheduling.requestStoryWrite({ storyId: "distill-refresh", reason: "correction" });
        yield* scheduling.requestStoryWrite({
          storyId: "distill-refresh",
          reason: "correction",
          refreshCause: "staleNow",
        });

        const jobs = yield* writeJobs;
        const seen = yield* Ref.make(Array.empty<StoryWriteTarget["refreshCause"]>());

        yield* Effect.forEach(
          jobs,
          ({ payload }) =>
            guardStoryWrite({
              payload,
              write: (target) =>
                Effect.as(
                  Ref.update(seen, (causes) => [...causes, target.refreshCause]),
                  [],
                ),
            }),
          { discard: true },
        );

        expect(Array.map(jobs, ({ idempotencyKey }) => idempotencyKey)).toStrictEqual([
          "distill-refresh-correction-0",
          "distill-refresh-correction-staleNow-0",
        ]);
        expect(yield* Ref.get(seen)).toStrictEqual([Option.none(), Option.some("staleNow")]);
      }).pipe(Effect.provide(RefreshTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
