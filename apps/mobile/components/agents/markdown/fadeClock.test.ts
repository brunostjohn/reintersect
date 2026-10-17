/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { STREAM_FRAME_MS } from "@/lib/agents/streamFade";
import { wakeAfterFrame } from "./fadeClock";

beforeEach(() => jest.useFakeTimers());

afterEach(() => jest.useRealTimers());

describe("wakeAfterFrame", () => {
  it("wakes every fading leaf that is nearly due in one batch", () => {
    const first = jest.fn();
    const second = jest.fn();

    wakeAfterFrame(first);
    jest.advanceTimersByTime(10);
    wakeAfterFrame(second);
    jest.advanceTimersByTime(STREAM_FRAME_MS - 10);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("waits a full frame after a leaf renders again", () => {
    const wake = jest.fn();
    const sleep = wakeAfterFrame(wake);

    jest.advanceTimersByTime(STREAM_FRAME_MS - 10);
    sleep();
    wakeAfterFrame(wake);
    jest.advanceTimersByTime(10);

    expect(wake).not.toHaveBeenCalled();

    jest.advanceTimersByTime(STREAM_FRAME_MS);

    expect(wake).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("never wakes a leaf that stopped fading", () => {
    const wake = jest.fn();

    wakeAfterFrame(wake)();
    jest.advanceTimersByTime(STREAM_FRAME_MS);

    expect(wake).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });
});
