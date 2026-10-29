import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Effect, Option, TestClock } from "effect";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { StoryScheduling } from "#stories/scheduling";
import { WRITE_STORY_BRIEF_JOB, WriteStoryBriefPayload } from "./contract.ts";
import { dueBriefWindow, markBriefRan, requestCreatedBrief } from "./trigger.ts";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const START = Date.parse("2026-10-24T09:00:00.000Z");

const ORG = "org-1";

const at = (minutes: number) => TestClock.setTime(START + minutes * MINUTE);

const phaseChange = Effect.flatMap(StoryScheduling, (scheduling) =>
  scheduling.requestBrief({ organizationId: ORG }),
);

const briefJobs = scheduledStoryJobs(WRITE_STORY_BRIEF_JOB, WriteStoryBriefPayload);

describe("StoryScheduling.requestBrief", () => {
  it.effect("waits for the third phase change, then briefs after 30 quiet minutes", () =>
    Effect.gen(function* () {
      yield* at(0);
      yield* phaseChange;
      yield* phaseChange;

      expect(yield* briefJobs).toStrictEqual([]);

      yield* phaseChange;

      expect(yield* briefJobs).toStrictEqual([
        {
          payload: {
            organizationId: ORG,
            trigger: "phaseChanges",
            windowEndedAt: START + 30 * MINUTE,
            quietDeadlineAt: START + 30 * MINUTE,
          },
          idempotencyKey: `story-brief:${ORG}-${START + 30 * MINUTE}-at-${START + 30 * MINUTE}`,
          delay: 30 * MINUTE,
        },
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("moves the brief back while phase changes keep landing and owns only the newest", () =>
    Effect.gen(function* () {
      yield* at(0);
      yield* Effect.all(Array.replicate(phaseChange, 3), { discard: true });
      yield* at(10);
      yield* phaseChange;

      const deadlines = Array.map(yield* briefJobs, ({ payload }) => payload.quietDeadlineAt);

      expect(deadlines).toStrictEqual([START + 30 * MINUTE, START + 40 * MINUTE]);

      yield* at(40);

      const stale = yield* dueBriefWindow({
        organizationId: ORG,
        quietDeadlineAt: START + 30 * MINUTE,
      });
      const due = yield* dueBriefWindow({
        organizationId: ORG,
        quietDeadlineAt: START + 40 * MINUTE,
      });

      expect(Option.isNone(stale)).toBe(true);
      expect(Option.map(due, ({ deadlineAt }) => deadlineAt)).toStrictEqual(
        Option.some(START + 40 * MINUTE),
      );
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("waits two hours after the last brief and counts phase changes from it", () =>
    Effect.gen(function* () {
      yield* at(0);
      yield* Effect.all(Array.replicate(phaseChange, 2), { discard: true });
      yield* markBriefRan({ organizationId: ORG, windowEndedAt: START });
      yield* at(1);
      yield* Effect.all(Array.replicate(phaseChange, 2), { discard: true });

      expect(yield* briefJobs).toStrictEqual([]);

      yield* phaseChange;

      expect(
        Array.map(yield* briefJobs, ({ payload, delay }) => ({ payload, delay })),
      ).toStrictEqual([
        {
          payload: {
            organizationId: ORG,
            trigger: "phaseChanges",
            windowEndedAt: START + 120 * MINUTE,
            quietDeadlineAt: START + 31 * MINUTE,
          },
          delay: 119 * MINUTE,
        },
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("requestCreatedBrief", () => {
  it.effect(
    "asks for the briefs of readers who have none half an hour after detection creates stories",
    () =>
      Effect.gen(function* () {
        yield* at(0);
        yield* requestCreatedBrief({ organizationId: ORG, createdStoryIds: [] });

        expect(yield* briefJobs).toStrictEqual([]);

        yield* requestCreatedBrief({ organizationId: ORG, createdStoryIds: ["story-new"] });
        yield* at(5);
        yield* requestCreatedBrief({ organizationId: ORG, createdStoryIds: ["story-newer"] });

        const bucket = Math.floor(START / (120 * MINUTE));

        expect(yield* briefJobs).toStrictEqual([
          {
            payload: {
              organizationId: ORG,
              trigger: "created",
              windowEndedAt: START + 30 * MINUTE,
            },
            idempotencyKey: `${ORG}-created-${bucket}`,
            delay: 30 * MINUTE,
          },
          {
            payload: {
              organizationId: ORG,
              trigger: "created",
              windowEndedAt: START + 35 * MINUTE,
            },
            idempotencyKey: `${ORG}-created-${bucket}`,
            delay: 30 * MINUTE,
          },
        ]);
      }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});
