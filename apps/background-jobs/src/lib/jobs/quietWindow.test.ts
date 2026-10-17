import type { QuietWindowState } from "@reintersect/chat-structuring/window";
import type { QuietWindowTiming } from "#lib/jobs/quietWindow";
import { describe, expect, it } from "@effect/vitest";
import { advanceQuietWindow } from "@reintersect/chat-structuring/window";
import { createUlid } from "@reintersect/database/ulid";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Duration, Effect, Option } from "effect";
import {
  advanceQuietWindows,
  completeQuietWindow,
  isQuietWindowDue,
  quietWindowJobKey,
  readQuietWindow,
} from "#lib/jobs/quietWindow";
import { advanceNotificationEpisodeWindows } from "#lib/notifications/notificationEpisodeWindow";

const PLACE: QuietWindowTiming = {
  quietPeriod: Duration.seconds(2),
  maximumDuration: Duration.seconds(6),
};

const BATCH: QuietWindowTiming = {
  quietPeriod: Duration.seconds(20),
  maximumDuration: Duration.seconds(45),
  maximumCount: 3,
};

const KEY = "structure-chat-place:team-1";

const arrival = (occurredAt: number) => ({ id: createUlid(occurredAt), occurredAt });

const advance = (timing: QuietWindowTiming, occurredAt: number) =>
  advanceQuietWindows({ activity: arrival(occurredAt), windows: [{ key: KEY, timing }] }).pipe(
    Effect.flatMap((windows) => Effect.fromNullable(windows[0])),
  );

describe("quiet windows", () => {
  it.effect("flushes after the quiet period when arrivals stop", () =>
    Effect.gen(function* () {
      const first = yield* advance(PLACE, 1000);
      const second = yield* advance(PLACE, 2500);

      expect(first.deadlineAt).toBe(3000);
      expect(second).toMatchObject({ startedAt: 1000, lastActivityAt: 2500, count: 2 });
      expect(second.deadlineAt).toBe(4500);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("caps a busy window at its maximum duration", () =>
    Effect.gen(function* () {
      const windows = yield* Effect.forEach([1000, 2500, 4000, 5500], (at) => advance(PLACE, at));

      expect(Array.map(windows, ({ deadlineAt }) => deadlineAt)).toEqual([3000, 4500, 6000, 7000]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("flushes at once when the window reaches its maximum count", () =>
    Effect.gen(function* () {
      const windows = yield* Effect.forEach([0, 5000, 9000], (at) => advance(BATCH, at));
      const full = yield* Array.last(windows);

      expect(Array.map(windows, ({ deadlineAt }) => deadlineAt)).toEqual([20_000, 25_000, 9000]);
      expect(full.count).toBe(3);
      expect(isQuietWindowDue(full, 9000)).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("ignores an arrival whose ULID is not newer", () =>
    Effect.gen(function* () {
      const newer = { id: createUlid(5000), occurredAt: 5000 };
      const older = { id: createUlid(1000), occurredAt: 1000 };

      const first = yield* advanceQuietWindows({
        activity: newer,
        windows: [{ key: KEY, timing: PLACE }],
      });
      const stale = yield* advanceQuietWindows({
        activity: older,
        windows: [{ key: KEY, timing: PLACE }],
      });

      expect(stale).toEqual(first);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("gives each deadline its own job key", () =>
    Effect.gen(function* () {
      const first = yield* advance(PLACE, 1000);
      const second = yield* advance(PLACE, 2500);

      expect(quietWindowJobKey(first)).toBe(`${KEY}-3000`);
      expect(quietWindowJobKey(second)).not.toBe(quietWindowJobKey(first));
      expect(isQuietWindowDue(second, 3000)).toBe(false);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("clears a digested window and restarts one with newer arrivals", () =>
    Effect.gen(function* () {
      const digesting = yield* advance(BATCH, 1000);
      const late = yield* advance(BATCH, 4000);
      const restarted = yield* completeQuietWindow({
        key: KEY,
        timing: BATCH,
        digestedThroughId: digesting.throughActivityId,
      });

      expect(restarted).toEqual(
        Option.some({
          key: KEY,
          throughActivityId: late.throughActivityId,
          startedAt: 4000,
          lastActivityAt: 4000,
          deadlineAt: 24_000,
          count: 1,
        }),
      );

      const cleared = yield* completeQuietWindow({
        key: KEY,
        timing: BATCH,
        digestedThroughId: late.throughActivityId,
      });

      expect(cleared).toEqual(Option.none());
      expect(yield* readQuietWindow(KEY)).toEqual(Option.none());
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("matches the notification episode window without a maximum count", () =>
    Effect.gen(function* () {
      const times = [0, 60_000, 120_000, 180_000, 240_000];
      const timing = { quietPeriod: Duration.seconds(90), maximumDuration: Duration.minutes(5) };

      const generic = yield* Effect.forEach(times, (at) => advance(timing, at));

      const episodes = yield* Effect.forEach(times, (at) =>
        advanceNotificationEpisodeWindows({
          activity: arrival(at),
          episodes: [{ memberId: "member-1", notificationId: "notification-1", ...timing }],
        }),
      );

      expect(Array.map(generic, ({ deadlineAt }) => deadlineAt)).toEqual(
        Array.map(Array.flatten(episodes), ({ deadlineAt }) => deadlineAt),
      );
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("matches the pure chat-structuring mirror", () =>
    Effect.gen(function* () {
      const times = [0, 4000, 9000, 12_000];
      const arrivals = Array.map(times, arrival);

      const redis = yield* Effect.forEach(arrivals, (activity) =>
        advanceQuietWindows({ activity, windows: [{ key: KEY, timing: BATCH }] }),
      );
      const [, mirror] = Array.mapAccum(
        arrivals,
        Option.none<QuietWindowState>(),
        (state, activity) => {
          const next = advanceQuietWindow({ state, arrival: activity, config: BATCH });

          return [Option.some(next.state), next.deadlineAt];
        },
      );

      expect(Array.map(Array.flatten(redis), ({ deadlineAt }) => deadlineAt)).toEqual(mirror);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
