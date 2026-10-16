/// <reference types="jest" />

import { RELATIVE_TICK_MS, relativeClock } from "./clock";

beforeEach(() => jest.useFakeTimers());

afterEach(() => jest.useRealTimers());

describe("relativeClock", () => {
  it("runs one interval for every subscriber and stops when the last one leaves", () => {
    const first = jest.fn();
    const second = jest.fn();
    const leaveFirst = relativeClock.subscribe(first);
    const leaveSecond = relativeClock.subscribe(second);

    expect(jest.getTimerCount()).toBe(1);

    jest.advanceTimersByTime(RELATIVE_TICK_MS);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    leaveFirst();

    expect(jest.getTimerCount()).toBe(1);

    leaveSecond();

    expect(jest.getTimerCount()).toBe(0);

    jest.advanceTimersByTime(RELATIVE_TICK_MS);

    expect(second).toHaveBeenCalledTimes(1);
  });

  it("starts a fresh interval for the next subscriber", () => {
    const listener = jest.fn();
    const leave = relativeClock.subscribe(listener);

    expect(jest.getTimerCount()).toBe(1);

    jest.advanceTimersByTime(RELATIVE_TICK_MS);
    leave();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});
