import { describe, expect, it } from "@effect/vitest";
import { FRENS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Exit, Layer, Option, TestClock } from "effect";
import { nextRoutineRunAt } from "#circleAgent/notepad/cadence";
import { AddJobError } from "#exports/errors/index";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { sweepCircleAgentRoutines } from "./sweep";

const TEST_TIMEOUT = { timeout: 60_000 };

const ROUTINE_ID = "routine-standup-digest";

const PLANNED_AT = Date.parse("2026-10-21T07:00:00.000Z");

const ONE_MINUTE = Duration.toMillis(Duration.minutes(1));

const TWO_HOURS = Duration.toMillis(Duration.hours(2));

const TEST_LAYER = Layer.mergeAll(createAllDbsLayer({ seed: true }), BackgroundJobsTestLayer);

const FAILING_ENQUEUE = Layer.succeed(BackgroundJobs, (() =>
  Effect.fail(
    new AddJobError({ jobId: "circle-agent-routine-run", originalError: Option.none() }),
  )) as unknown as BackgroundJobs);

interface RoutineSeed {
  readonly status?: "active" | "paused";
}

const seedRoutine = ({ status = "active" }: RoutineSeed = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.circleAgentRoutine.create({
      data: {
        id: ROUTINE_ID,
        organizationId: REINTERSECT_ORG_ID,
        teamId: FRENS_TEAM_ID,
        title: "Standup digest",
        instruction: "Sum up what moved since yesterday.",
        weekdays: [1, 2, 3, 4, 5],
        minuteOfDay: 480,
        timeZone: "Europe/Dublin",
        status,
        nextRunAt: new Date(PLANNED_AT),
      },
    }),
  );

const routineRow = Effect.flatMap(PrismaService, (db) =>
  db.circleAgentRoutine.findUniqueOrThrow({ where: { id: ROUTINE_ID } }),
);

const scheduledRuns = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.filter(jobs, ({ jobId }) => jobId === "circle-agent-routine-run"),
  ),
);

const firedEvents = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  Effect.map(getCapturedEvents, (events) =>
    Array.filter(events, ({ event }) => event === "circle_agent_routine_fired"),
  ),
);

const sweepAt = (now: number) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(now);
    yield* sweepCircleAgentRoutines;
  });

describe("sweepCircleAgentRoutines", () => {
  it.effect(
    "claims a due routine once with a compare-and-set, advances it and enqueues one run",
    () =>
      Effect.gen(function* () {
        const now = PLANNED_AT + ONE_MINUTE;

        yield* seedRoutine();
        yield* TestClock.setTime(now);
        yield* Effect.all([sweepCircleAgentRoutines, sweepCircleAgentRoutines], {
          concurrency: 2,
        });
        yield* sweepCircleAgentRoutines;

        const row = yield* routineRow;

        expect(yield* scheduledRuns).toStrictEqual([
          {
            jobId: "circle-agent-routine-run",
            payload: { routineId: ROUTINE_ID, plannedAt: PLANNED_AT },
            idempotencyKey: `${ROUTINE_ID}-${PLANNED_AT}`,
            options: { attempts: 3, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
          },
        ]);
        expect(row.nextRunAt).toStrictEqual(
          nextRoutineRunAt({ routine: row, after: new Date(now) }),
        );
        expect(yield* firedEvents).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "still enqueues a run that is late but inside the two hour grace",
    () =>
      Effect.gen(function* () {
        yield* seedRoutine();
        yield* sweepAt(PLANNED_AT + TWO_HOURS - ONE_MINUTE);

        expect(Array.map(yield* scheduledRuns, ({ payload }) => payload)).toStrictEqual([
          { routineId: ROUTINE_ID, plannedAt: PLANNED_AT },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records a run more than two hours late as missed, enqueues nothing and still advances",
    () =>
      Effect.gen(function* () {
        const now = PLANNED_AT + TWO_HOURS + ONE_MINUTE;

        yield* seedRoutine();
        yield* sweepAt(now);
        yield* sweepAt(now + ONE_MINUTE);

        const row = yield* routineRow;

        expect(yield* scheduledRuns).toStrictEqual([]);
        expect(yield* firedEvents).toMatchObject([
          {
            event: "circle_agent_routine_fired",
            properties: { outcome: "missed", late_minutes: 121 },
          },
        ]);
        expect(row.nextRunAt?.getTime()).toBeGreaterThan(now);
        expect(row.lastRunAt).toBeNull();
        expect(row.runCount).toBe(0);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a paused routine alone even when its next run is due",
    () =>
      Effect.gen(function* () {
        yield* seedRoutine({ status: "paused" });
        yield* sweepAt(PLANNED_AT + ONE_MINUTE);

        expect(yield* scheduledRuns).toStrictEqual([]);
        expect((yield* routineRow).nextRunAt).toStrictEqual(new Date(PLANNED_AT));
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "puts a claimed run back when it can't be enqueued, so the next sweep enqueues it",
    () =>
      Effect.gen(function* () {
        yield* seedRoutine();
        yield* TestClock.setTime(PLANNED_AT + ONE_MINUTE);

        const failed = yield* sweepCircleAgentRoutines.pipe(
          Effect.provide(FAILING_ENQUEUE),
          Effect.exit,
        );

        expect(Exit.isFailure(failed)).toBe(true);
        expect((yield* routineRow).nextRunAt).toStrictEqual(new Date(PLANNED_AT));

        const runs = yield* Effect.zipRight(sweepCircleAgentRoutines, scheduledRuns).pipe(
          Effect.provide(BackgroundJobsTestLayer),
        );

        expect(Array.map(runs, ({ payload }) => payload)).toStrictEqual([
          { routineId: ROUTINE_ID, plannedAt: PLANNED_AT },
        ]);
        expect((yield* routineRow).nextRunAt?.getTime()).toBeGreaterThan(PLANNED_AT);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
