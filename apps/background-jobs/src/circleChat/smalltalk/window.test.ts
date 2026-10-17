import { describe, expect, it } from "@effect/vitest";
import { createUlid } from "@reintersect/database/ulid";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Effect, Layer, Option, Ref, TestClock } from "effect";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import {
  CircleChatPeriodicSchedulingTest,
  CircleChatSchedulingRecorder,
} from "#circleChat/periodicScheduling";
import { quietWindowJobKey } from "#lib/jobs/quietWindow";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { readSmalltalkRewind } from "./cursor.ts";
import { advanceSmalltalkMemoryWindow } from "./window.ts";

const MINUTE = 60_000;

const START = Date.parse("2026-10-10T09:00:00.000Z");

const testLayer = Layer.mergeAll(RedisTestLayer, CircleChatPeriodicSchedulingTest);

const schedulingLayer = StructuringSchedulingLive.pipe(
  Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
);

const smalltalkAt = (minutes: number) =>
  advanceSmalltalkMemoryWindow({
    teamId: "team-1",
    entryId: createUlid(START + minutes * MINUTE),
    occurredAt: START + minutes * MINUTE,
  });

const activityAt = (minutes: number) => ({
  teamId: "team-1",
  activity: { id: createUlid(START + minutes * MINUTE), occurredAt: START + minutes * MINUTE },
  restartKey: Option.none<string>(),
});

const windowKeys = (minutes: ReadonlyArray<number>) =>
  Array.map(
    minutes,
    (minute) => `extract-circle-chat-smalltalk-memory:team-1-${START + minute * MINUTE}`,
  );

describe("advanceSmalltalkMemoryWindow", () => {
  it.effect(
    "waits for an hour of quiet, past the pending horizon, and never more than 6 hours",
    () =>
      Effect.gen(function* () {
        const recorder = yield* CircleChatSchedulingRecorder;

        yield* TestClock.setTime(START);
        yield* Effect.forEach([0, 10, 200, 359], smalltalkAt, { discard: true });

        const windows = Array.filterMap(yield* Ref.get(recorder), (call) =>
          call.job === "smalltalkWindow" ? Option.some(call.window) : Option.none(),
        );

        expect(Array.map(windows, ({ deadlineAt }) => (deadlineAt - START) / MINUTE)).toEqual([
          60, 70, 260, 360,
        ]);
        expect(Array.map(windows, quietWindowJobKey)).toEqual(windowKeys([60, 70, 260, 360]));
      }).pipe(Effect.provide(testLayer)),
  );
});

describe("StructuringScheduling small talk windows", () => {
  it.effect("advances the same window from the send path under the same job key", () =>
    Effect.gen(function* () {
      const scheduling = yield* StructuringScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* TestClock.setTime(START);
      yield* scheduling.advanceSmalltalk(activityAt(0));
      yield* scheduling.advanceSmalltalk(activityAt(10));

      expect(
        Array.map(yield* jobs.getScheduledJobs, ({ jobId, payload, idempotencyKey }) => ({
          jobId,
          payload,
          idempotencyKey,
        })),
      ).toEqual(
        Array.map(windowKeys([60, 70]), (idempotencyKey) => ({
          jobId: "extract-circle-chat-smalltalk-memory",
          payload: { teamId: "team-1", trigger: "window" },
          idempotencyKey,
        })),
      );
    }).pipe(Effect.provide(schedulingLayer)),
  );

  it.effect("keeps the earliest rewound entry and advances the window on every rewind", () =>
    Effect.gen(function* () {
      const scheduling = yield* StructuringScheduling;
      const jobs = yield* BackgroundJobsTest;

      const [early, late] = [createUlid(START - 30 * MINUTE), createUlid(START - 10 * MINUTE)];

      yield* TestClock.setTime(START);
      yield* scheduling.rewindSmalltalk({ ...activityAt(0), entryId: late });
      yield* scheduling.rewindSmalltalk({ ...activityAt(1), entryId: early });
      yield* scheduling.rewindSmalltalk({ ...activityAt(2), entryId: late });

      expect(yield* readSmalltalkRewind("team-1")).toEqual(Option.some(early));
      expect(
        Array.map(yield* jobs.getScheduledJobs, ({ idempotencyKey }) => idempotencyKey),
      ).toEqual(windowKeys([60, 61, 62]));
    }).pipe(Effect.provide(schedulingLayer)),
  );
});
