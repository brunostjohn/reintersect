/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { PrefetchJob, Zero } from "./types";
import { VisibleTracker } from "./visibleTracker";

const fakeZero = () => ({ closed: false }) as unknown as Zero;

const job = (key: string): PrefetchJob => ({ key, priority: "visible", run: () => [] });

const tracker = () => {
  const releases = new Map<string, jest.Mock>();
  const hold = jest.fn((_zero: Zero, { key }: PrefetchJob) => {
    const release = jest.fn();
    releases.set(key, release);
    return release;
  });
  const onScroll = jest.fn();
  const visible = new VisibleTracker({
    holder: { hold },
    restMs: 150,
    offscreenMs: 30_000,
    limit: 2,
    onScroll,
  });

  return { visible, hold, onScroll, releaseOf: (key: string) => releases.get(key) };
};

const heldKeys = (hold: jest.Mock) => hold.mock.calls.map(([, { key }]) => key);

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("VisibleTracker", () => {
  it("waits for the list to rest 150ms, then holds the first visible rows", () => {
    const { visible, hold, onScroll } = tracker();
    const zero = fakeZero();

    visible.update(zero, [job("a"), job("b"), job("c")]);
    expect(onScroll).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(149);
    expect(hold).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(heldKeys(hold)).toEqual(["a", "b"]);
  });

  it("only holds what is visible once scrolling stops", () => {
    const { visible, hold } = tracker();
    const zero = fakeZero();

    visible.update(zero, [job("a"), job("b")]);
    jest.advanceTimersByTime(100);
    visible.update(zero, [job("c"), job("d")]);
    jest.advanceTimersByTime(150);

    expect(heldKeys(hold)).toEqual(["c", "d"]);
  });

  it("releases rows 30s after they leave the viewport", () => {
    const { visible, releaseOf } = tracker();
    const zero = fakeZero();

    visible.update(zero, [job("a")]);
    jest.advanceTimersByTime(150);
    visible.update(zero, [job("b")]);
    jest.advanceTimersByTime(150);
    jest.advanceTimersByTime(29_999);
    expect(releaseOf("a")).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(releaseOf("a")).toHaveBeenCalledTimes(1);
    expect(releaseOf("b")).not.toHaveBeenCalled();
  });

  it("keeps a row that comes back before its 30s run out", () => {
    const { visible, hold, releaseOf } = tracker();
    const zero = fakeZero();

    visible.update(zero, [job("a")]);
    jest.advanceTimersByTime(150);
    visible.update(zero, [job("b")]);
    jest.advanceTimersByTime(10_000);
    visible.update(zero, [job("a")]);
    jest.advanceTimersByTime(60_000);

    expect(heldKeys(hold)).toEqual(["a", "b"]);
    expect(releaseOf("a")).not.toHaveBeenCalled();
    expect(releaseOf("b")).toHaveBeenCalledTimes(1);
  });

  it("releases everything on dispose", () => {
    const { visible, releaseOf } = tracker();

    visible.update(fakeZero(), [job("a"), job("b")]);
    jest.advanceTimersByTime(150);
    visible.dispose();

    expect(releaseOf("a")).toHaveBeenCalledTimes(1);
    expect(releaseOf("b")).toHaveBeenCalledTimes(1);
  });
});
