import { describe, expect, it } from "@effect/vitest";
import { createUlid } from "@reintersect/database/ulid";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Effect, Layer, Option, Schema, TestClock } from "effect";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import {
  AMBIENT_JOB,
  AMBIENT_WINDOW_MAX_MESSAGES,
  ambientWindowKey,
  CircleAgentAmbientPayload,
} from "./window.ts";

const SECOND = 1000;

const START = Date.parse("2026-10-22T09:00:00.000Z");

const schedulingLayer = StructuringSchedulingLive.pipe(
  Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
);

const sendAt = (seconds: number, teamId = "team-1") =>
  Effect.flatMap(StructuringScheduling, (scheduling) =>
    scheduling.advanceAmbient({
      teamId,
      activity: { id: createUlid(START + seconds * SECOND), occurredAt: START + seconds * SECOND },
    }),
  );

const ambientJobs = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.filterMap(jobs, ({ jobId, payload, idempotencyKey, options }) =>
      Option.map(
        Option.filter(
          Schema.decodeUnknownOption(CircleAgentAmbientPayload)(payload),
          () => jobId === AMBIENT_JOB,
        ),
        (decoded) => ({ payload: decoded, idempotencyKey, delay: options.delay }),
      ),
    ),
  ),
);

const deadlines = Effect.map(ambientJobs, (jobs) =>
  Array.map(jobs, ({ payload }) => (payload.deadlineAt - START) / SECOND),
);

describe("StructuringScheduling.advanceAmbient", () => {
  it.effect("keys the window per circle and waits for 30 seconds of quiet", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      yield* sendAt(0);
      yield* sendAt(10);
      yield* sendAt(10, "team-2");

      expect(ambientWindowKey("team-1")).toBe("circle-agent-ambient:team-1");
      expect(yield* ambientJobs).toEqual([
        {
          payload: { teamId: "team-1", deadlineAt: START + 30 * SECOND },
          idempotencyKey: `circle-agent-ambient:team-1-${START + 30 * SECOND}`,
          delay: 30 * SECOND,
        },
        {
          payload: { teamId: "team-1", deadlineAt: START + 40 * SECOND },
          idempotencyKey: `circle-agent-ambient:team-1-${START + 40 * SECOND}`,
          delay: 40 * SECOND,
        },
        {
          payload: { teamId: "team-2", deadlineAt: START + 40 * SECOND },
          idempotencyKey: `circle-agent-ambient:team-2-${START + 40 * SECOND}`,
          delay: 40 * SECOND,
        },
      ]);
    }).pipe(Effect.provide(schedulingLayer)),
  );

  it.effect("never waits more than 120 seconds from the first message", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      yield* Effect.forEach([0, 25, 50, 75, 100, 115], (seconds) => sendAt(seconds), {
        discard: true,
      });

      expect(yield* deadlines).toEqual([30, 55, 80, 105, 120, 120]);
    }).pipe(Effect.provide(schedulingLayer)),
  );

  it.effect("closes the window as soon as it holds 20 messages", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      yield* Effect.forEach(
        Array.range(1, AMBIENT_WINDOW_MAX_MESSAGES),
        (seconds) => sendAt(seconds),
        { discard: true },
      );

      expect(Array.takeRight(yield* deadlines, 2)).toEqual([49, AMBIENT_WINDOW_MAX_MESSAGES]);
    }).pipe(Effect.provide(schedulingLayer)),
  );
});
