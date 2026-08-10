import { describe, expect, it } from "@effect/vitest";
import { createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { Effect, Exit, TestClock } from "effect";
import { clampCreatedAt, clampEventArgs } from "#mutations/server/createdAt";

const NOW = 1_753_996_800_000;
const MINUTE = 60_000;

describe("clampCreatedAt", () => {
  it.effect(
    "passes through values inside the window",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);

      expect(yield* clampCreatedAt(NOW - 1000)).toBe(NOW - 1000);
      expect(yield* clampCreatedAt(NOW - 5 * MINUTE)).toBe(NOW - 5 * MINUTE);
    }),
  );

  it.effect(
    "clamps stale and future values to the window edges",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);

      expect(yield* clampCreatedAt(NOW - 10 * MINUTE)).toBe(NOW - 5 * MINUTE);
      expect(yield* clampCreatedAt(NOW + 30_000)).toBe(NOW + 1000);
    }),
  );
});

describe("clampEventArgs", () => {
  it.effect(
    "keeps an in-window pair untouched",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);
      const eventId = createUlid(NOW - 1000);

      const result = yield* clampEventArgs({ eventId, createdAt: NOW - 1000 });

      expect(result.eventId).toBe(eventId);
      expect(result.createdAt).toBe(NOW - 1000);
    }),
  );

  it.effect(
    "rewrites the timestamp while preserving the random bits",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);
      const eventId = createUlid(NOW - 10 * MINUTE);

      const result = yield* clampEventArgs({ eventId, createdAt: NOW - 10 * MINUTE });

      expect(result.createdAt).toBe(NOW - 5 * MINUTE);
      expect(decodeUlidTime(result.eventId)).toBe(NOW - 5 * MINUTE);
      expect(result.eventId.slice(10)).toBe(eventId.slice(10));
    }),
  );

  it.effect(
    "floors at the conversation tail",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);
      const eventId = createUlid(NOW - 1000);

      const result = yield* clampEventArgs({
        eventId,
        createdAt: NOW - 1000,
        floorMs: NOW - 500,
      });

      expect(result.createdAt).toBe(NOW - 499);
      expect(decodeUlidTime(result.eventId)).toBe(NOW - 499);
    }),
  );

  it.effect(
    "fails when the ULID timestamp disagrees with createdAt",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);

      const exit = yield* clampEventArgs({
        eventId: createUlid(NOW - 2000),
        createdAt: NOW - 1000,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});
