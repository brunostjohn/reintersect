/// <reference types="jest" />

import { act, renderHook } from "@testing-library/react-native";
import { useNow } from "./useNow";

const START_MS = Date.parse("2026-10-15T09:00:00.000Z");
const SECOND_MS = 1000;
const HOUR_MS = 60 * 60 * SECOND_MS;

interface NowProps {
  readonly tickMs: number;
  readonly resetKey?: string;
}

const renderNow = (initialProps: NowProps) =>
  renderHook(({ tickMs, resetKey }: NowProps) => useNow(tickMs, resetKey), { initialProps });

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(START_MS);
});

afterEach(() => {
  jest.useRealTimers();
});

it("ticks at the given interval", () => {
  const { result } = renderNow({ tickMs: 15 * SECOND_MS });

  expect(result.current).toBe(START_MS);

  act(() => jest.advanceTimersByTime(15 * SECOND_MS));

  expect(result.current).toBe(START_MS + 15 * SECOND_MS);
});

it("reads the clock again when the tick interval changes", () => {
  const { result, rerender } = renderNow({ tickMs: HOUR_MS, resetKey: "call-1" });

  jest.setSystemTime(START_MS + 20 * 60 * SECOND_MS);
  rerender({ tickMs: 15 * SECOND_MS, resetKey: "call-1" });

  expect(result.current).toBe(START_MS + 20 * 60 * SECOND_MS);
});

it("reads the clock again when the row is reused for another reset key", () => {
  const { result, rerender } = renderNow({ tickMs: 15 * SECOND_MS, resetKey: "call-1" });

  jest.setSystemTime(START_MS + 10 * SECOND_MS);
  rerender({ tickMs: 15 * SECOND_MS, resetKey: "call-1" });

  expect(result.current).toBe(START_MS);

  rerender({ tickMs: 15 * SECOND_MS, resetKey: "call-2" });

  expect(result.current).toBe(START_MS + 10 * SECOND_MS);
});
