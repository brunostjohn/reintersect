/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { renderHook } from "@testing-library/react-native";
import { useHomeArrival } from "./useHomeArrival";

interface StateRow {
  readonly lastActiveAt: number;
  readonly homeLookedAt?: number | null;
  readonly homeSinceAt?: number | null;
  readonly homeVisitStartedAt?: number | null;
}

const mockState: { current: StateRow | undefined } = { current: undefined };

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [mockState.current, { type: "complete" }],
}));
jest.mock("@reintersect/zero", () => ({ queries: { home: { state: () => "home.state" } } }));
jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/activityHome"),
);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.UTC(2026, 9, 22, 9, 41);

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
  mockState.current = undefined;
});

const render = (refreshedAt: number) =>
  renderHook(({ at }: { at: number }) => useHomeArrival({ enabled: true, refreshedAt: at }), {
    initialProps: { at: refreshedAt },
  });

it("keeps the window it opened with once the visit's look lands", () => {
  const lookedAt = NOW - 2 * HOUR;
  mockState.current = {
    lastActiveAt: lookedAt,
    homeLookedAt: lookedAt,
    homeSinceAt: lookedAt - HOUR,
  };
  const view = render(0);

  expect([view.result.current.since, view.result.current.until]).toEqual([lookedAt, NOW]);

  mockState.current = {
    lastActiveAt: NOW + 300,
    homeLookedAt: NOW + 300,
    homeSinceAt: lookedAt,
    homeVisitStartedAt: NOW + 300,
  };
  view.rerender({ at: NOW + 300 });

  expect([view.result.current.since, view.result.current.until]).toEqual([lookedAt, NOW]);
});

it("reads a recorded visit's window", () => {
  const startedAt = NOW - 4 * MINUTE;
  mockState.current = {
    lastActiveAt: startedAt,
    homeLookedAt: startedAt,
    homeSinceAt: NOW - 3 * HOUR,
    homeVisitStartedAt: startedAt,
  };
  const view = render(0);

  expect([view.result.current.since, view.result.current.until]).toEqual([
    NOW - 3 * HOUR,
    startedAt,
  ]);
});
