import { HOME_FIRST_VISIT_LOOKBACK } from "@reintersect/effect/schema";
import { Duration } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HomeArrival } from "./homeArrival.svelte";

interface StateRow {
  lastActiveAt: number;
  awayStartedAt?: number | null;
  awayEndedAt?: number | null;
  homeLookedAt?: number | null;
  homeSinceAt?: number | null;
  homeVisitStartedAt?: number | null;
}

interface StateView {
  current: StateRow | undefined;
  complete: boolean;
  error: unknown;
  refetch: () => void;
}

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const NINE_AM = Date.UTC(2026, 9, 13, 9, 0);

const NOW = NINE_AM + 41 * MINUTE + 12_000;

const mocks = vi.hoisted(() => ({ view: undefined as unknown }));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => mocks.view }));

const arrive = (current: StateRow | undefined, complete = true) => {
  const view = $state<StateView>({ current, complete, error: undefined, refetch: () => undefined });
  mocks.view = view;
  const holder: { arrival?: HomeArrival } = {};
  const cleanup = $effect.root(() => {
    holder.arrival = new HomeArrival();
  });
  flushSync();
  if (!holder.arrival) throw new Error("Expected a Home arrival");

  return { arrival: holder.arrival, cleanup, view };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

test("names the window the look will settle on before the look lands", () => {
  const lookedAt = NOW - 2 * HOUR;
  const { arrival, cleanup, view } = arrive({
    lastActiveAt: lookedAt,
    homeLookedAt: lookedAt,
    homeSinceAt: lookedAt - 5 * HOUR,
  });

  expect(arrival.sinceArgs).toStrictEqual({ since: lookedAt, until: NOW });

  view.current = {
    lastActiveAt: NOW + 300,
    homeLookedAt: NOW + 300,
    homeSinceAt: lookedAt,
    homeVisitStartedAt: NOW + 300,
  };

  expect(arrival.sinceArgs).toStrictEqual({ since: lookedAt, until: NOW });
  cleanup();
});

test("waits for the state row, then looks a day back from the hour on a first visit", () => {
  const { arrival, cleanup, view } = arrive(undefined, false);

  expect(arrival.sinceArgs).toBeUndefined();

  view.complete = true;

  expect(arrival.sinceArgs).toStrictEqual({
    since: NINE_AM - Duration.toMillis(HOME_FIRST_VISIT_LOOKBACK),
    until: NOW,
  });
  cleanup();
});

test("shows the away window the look will record, asking for its brief once it is recorded", () => {
  const lastActiveAt = NOW - 9 * HOUR;
  const { arrival, cleanup, view } = arrive({
    lastActiveAt,
    homeLookedAt: lastActiveAt,
    homeSinceAt: lastActiveAt - HOUR,
  });

  expect(arrival.awayWindow?.startedAt).toBe(lastActiveAt);
  expect(arrival.briefArgs).toBeUndefined();

  view.current = {
    lastActiveAt: NOW + 300,
    awayStartedAt: lastActiveAt,
    awayEndedAt: NOW + 300,
    homeLookedAt: NOW + 300,
    homeSinceAt: lastActiveAt,
  };

  expect(arrival.awayWindow).toStrictEqual({ startedAt: lastActiveAt, endedAt: NOW + 300 });
  expect(arrival.briefArgs).toStrictEqual({ windowEndedAt: NOW + 300 });
  expect(arrival.sinceArgs).toStrictEqual({ since: lastActiveAt, until: NOW });
  cleanup();
});

test("reads a recorded visit's window and keeps it through later looks", () => {
  const startedAt = NOW - 4 * MINUTE;
  const { arrival, cleanup, view } = arrive({
    lastActiveAt: startedAt,
    homeLookedAt: startedAt,
    homeSinceAt: NOW - 3 * HOUR,
    homeVisitStartedAt: startedAt,
  });

  expect(arrival.sinceArgs).toStrictEqual({ since: NOW - 3 * HOUR, until: startedAt });

  view.current = {
    lastActiveAt: NOW + 300,
    homeLookedAt: NOW + 300,
    homeSinceAt: NOW - 3 * HOUR,
    homeVisitStartedAt: startedAt,
  };
  vi.advanceTimersByTime(MINUTE);

  expect(arrival.sinceArgs).toStrictEqual({ since: NOW - 3 * HOUR, until: startedAt });
  cleanup();
});

test("moves to the next window the moment the visit gap passes without a look", () => {
  const lookedAt = NOW - 5 * MINUTE;
  const { arrival, cleanup } = arrive({
    lastActiveAt: lookedAt,
    homeLookedAt: lookedAt,
    homeSinceAt: NOW - 3 * HOUR,
  });

  expect(arrival.since).toBe(NOW - 3 * HOUR);

  vi.advanceTimersByTime(5 * MINUTE);

  expect(arrival.since).toBe(NOW - 3 * HOUR);

  vi.advanceTimersByTime(1);

  expect(arrival.since).toBe(lookedAt);
  cleanup();
});
