import { describe, expect, it } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Duration, Effect, Layer, TestClock } from "effect";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import {
  ASSIGN_STORY_UNITS_JOB,
  AssignStoryUnitsPayload,
  DETECT_STORY_THEMES_JOB,
  DetectStoryThemesPayload,
} from "./contract.ts";
import {
  deferAssignment,
  deferDetection,
  holdStoryRoom,
  STORY_ROOM_BUSY_DELAY,
  storyRoomBusy,
} from "./limits.ts";
import { scheduledStoryJobs } from "./testFixtures.ts";

const ORGANIZATION_ID = "org-room-limits";

const ROOM_KEY = "workspace";

const LimitsTestLayer = Layer.merge(BackgroundJobsTestLayer, RedisTestLayer);

describe("story room limits", () => {
  it.effect("lets one story job hold a room until its scope closes", () =>
    Effect.gen(function* () {
      const held = yield* Effect.scoped(
        Effect.gen(function* () {
          const first = yield* holdStoryRoom(ORGANIZATION_ID, ROOM_KEY);
          const second = yield* Effect.scoped(holdStoryRoom(ORGANIZATION_ID, ROOM_KEY));
          const busy = yield* storyRoomBusy(ORGANIZATION_ID, ROOM_KEY);

          return [first, second, busy];
        }),
      );
      const busyAfter = yield* storyRoomBusy(ORGANIZATION_ID, ROOM_KEY);

      expect(held).toStrictEqual([true, false, true]);
      expect(busyAfter).toBe(false);
    }).pipe(Effect.provide(LimitsTestLayer)),
  );

  it.effect("defers an assignment by about a minute instead of running it beside the holder", () =>
    Effect.gen(function* () {
      const payload = {
        organizationId: ORGANIZATION_ID,
        roomKey: ROOM_KEY,
        unitKeys: ["conv:room-limits"],
      };

      yield* deferAssignment(payload);

      const scheduled = yield* scheduledStoryJobs(ASSIGN_STORY_UNITS_JOB, AssignStoryUnitsPayload);
      const delays = Array.map(scheduled, ({ delay }) => delay ?? 0);

      expect(Array.map(scheduled, (job) => job.payload)).toStrictEqual([payload]);
      expect(delays[0]).toBeGreaterThanOrEqual(Duration.toMillis(STORY_ROOM_BUSY_DELAY));
      expect(delays[0]).toBeLessThan(Duration.toMillis(STORY_ROOM_BUSY_DELAY) + 30_000);
    }).pipe(Effect.provide(LimitsTestLayer)),
  );

  it.effect(
    "keys a deferral by its payload and minute, so repeats in one minute collapse to one job",
    () =>
      Effect.gen(function* () {
        const payload = {
          organizationId: ORGANIZATION_ID,
          roomKey: ROOM_KEY,
          unitKeys: ["conv:room-limits-a", "conv:room-limits-b"],
        };

        yield* deferAssignment(payload);
        yield* deferAssignment({
          ...payload,
          unitKeys: ["conv:room-limits-b", "conv:room-limits-a"],
        });
        yield* deferAssignment({ ...payload, unitKeys: ["conv:room-limits-c"] });
        yield* TestClock.adjust(STORY_ROOM_BUSY_DELAY);
        yield* deferAssignment(payload);

        const [first, reordered, other, nextMinute] = Array.map(
          yield* scheduledStoryJobs(ASSIGN_STORY_UNITS_JOB, AssignStoryUnitsPayload),
          ({ idempotencyKey }) => idempotencyKey,
        );

        expect(first).toBeDefined();
        expect(reordered).toBe(first);
        expect(other).not.toBe(first);
        expect(nextMinute).not.toBe(first);
      }).pipe(Effect.provide(LimitsTestLayer)),
  );

  it.effect("keys a deferred detection by room, trigger and minute", () =>
    Effect.gen(function* () {
      const payload = {
        organizationId: ORGANIZATION_ID,
        roomKey: ROOM_KEY,
        trigger: "import" as const,
      };

      yield* deferDetection(payload);
      yield* deferDetection(payload);
      yield* deferDetection({ ...payload, trigger: "pool" });

      const [first, repeat, pool] = Array.map(
        yield* scheduledStoryJobs(DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload),
        ({ idempotencyKey }) => idempotencyKey,
      );

      expect(first).toBeDefined();
      expect(repeat).toBe(first);
      expect(pool).not.toBe(first);
    }).pipe(Effect.provide(LimitsTestLayer)),
  );
});
