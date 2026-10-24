import type {
  ScheduleUnpromptedTurnOptions,
  UnpromptedScheduleOutcome,
} from "#circleAgent/unpromptedTypes";
import { describe, expect, it } from "@effect/vitest";
import { FRENS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Option, TestClock } from "effect";
import { beforeEach } from "vitest";
import { CircleAgentUnpromptedScheduling, UnpromptedAnchor } from "#circleAgent/unpromptedTypes";
import { runCircleAgentRoutine } from "./run";

const TEST_TIMEOUT = { timeout: 60_000 };

const ROUTINE_ID = "routine-weekly-recap";

const PLANNED_AT = Date.parse("2026-10-21T07:00:00.000Z");

const NOW = PLANNED_AT + Duration.toMillis(Duration.minutes(3));

const PAYLOAD = { routineId: ROUTINE_ID, plannedAt: PLANNED_AT };

interface SchedulerFake {
  calls: Array<ScheduleUnpromptedTurnOptions>;
  outcomes: Array<UnpromptedScheduleOutcome>;
}

const fake: SchedulerFake = { calls: [], outcomes: [] };

const SchedulingTestLayer = Layer.succeed(CircleAgentUnpromptedScheduling, {
  schedule: (options) =>
    Effect.sync(() => {
      fake.calls.push(options);

      return fake.outcomes.shift() ?? "scheduled";
    }),
});

const TEST_LAYER = Layer.mergeAll(createAllDbsLayer({ seed: true }), SchedulingTestLayer);

const seedRoutine = Effect.flatMap(PrismaService, (db) =>
  db.circleAgentRoutine.create({
    data: {
      id: ROUTINE_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: FRENS_TEAM_ID,
      title: "Weekly recap",
      instruction: "Recap what this circle agreed this week.",
      weekdays: [5],
      minuteOfDay: 420,
      timeZone: "Europe/Dublin",
      nextRunAt: new Date(PLANNED_AT + Duration.toMillis(Duration.days(7))),
    },
  }),
);

const routineRow = Effect.flatMap(PrismaService, (db) =>
  db.circleAgentRoutine.findUniqueOrThrow({ where: { id: ROUTINE_ID } }),
);

const firedEvents = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  Effect.map(getCapturedEvents, (events) =>
    Array.filter(events, ({ event }) => event === "circle_agent_routine_fired"),
  ),
);

const runAt = (now: number) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(now);
    yield* runCircleAgentRoutine(PAYLOAD);
  });

describe("runCircleAgentRoutine", () => {
  beforeEach(() => {
    fake.calls = [];
    fake.outcomes = [];
  });

  it.effect(
    "starts a routine turn in its home circle and records the run",
    () =>
      Effect.gen(function* () {
        yield* seedRoutine;
        yield* runAt(NOW);

        const row = yield* routineRow;

        expect(fake.calls).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            circleId: FRENS_TEAM_ID,
            sourceKey: `${ROUTINE_ID}-${PLANNED_AT}`,
            anchor: UnpromptedAnchor.NewMessage({ teamId: FRENS_TEAM_ID }),
            origin: { _tag: "Routine", routineId: ROUTINE_ID, plannedAt: PLANNED_AT },
            connectionMemberId: Option.none(),
          },
        ]);
        expect(row.runCount).toBe(1);
        expect(row.lastRunAt).toStrictEqual(new Date(NOW));
        expect(row.status).toBe("active");
        expect(yield* firedEvents).toMatchObject([
          {
            event: "circle_agent_routine_fired",
            properties: { outcome: "posted", late_minutes: 3 },
          },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "counts a redelivered run once",
    () =>
      Effect.gen(function* () {
        fake.outcomes = ["scheduled", "duplicate"];

        yield* seedRoutine;
        yield* runAt(NOW);
        yield* runAt(NOW + Duration.toMillis(Duration.seconds(30)));

        expect(fake.calls).toHaveLength(2);
        expect((yield* routineRow).runCount).toBe(1);
        expect(yield* firedEvents).toHaveLength(1);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records unavailable when the scheduler can't start the turn",
    () =>
      Effect.gen(function* () {
        fake.outcomes = ["unavailable"];

        yield* seedRoutine;
        yield* runAt(NOW);

        expect((yield* routineRow).runCount).toBe(1);
        expect(yield* firedEvents).toMatchObject([
          { properties: { outcome: "unavailable", late_minutes: 3 } },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "pauses the routine instead of running it once its circle becomes external",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedRoutine;
        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { external: true } });
        yield* runAt(NOW);
        yield* runAt(NOW + Duration.toMillis(Duration.minutes(1)));

        const row = yield* routineRow;

        expect(fake.calls).toStrictEqual([]);
        expect(row.status).toBe("paused");
        expect(row.pausedReason).toBe("circleShared");
        expect(row.runCount).toBe(0);
        expect(yield* firedEvents).toMatchObject([{ properties: { outcome: "paused" } }]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "does nothing for a routine that no longer exists",
    () =>
      Effect.gen(function* () {
        yield* runAt(NOW);

        expect(fake.calls).toStrictEqual([]);
        expect(yield* firedEvents).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );
});
