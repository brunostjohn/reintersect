/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { PrefetchJob, PrefetchPriority, Zero } from "./types";
import { PrefetchJobSet } from "./jobSet";

const fakeZero = () => ({ closed: false }) as unknown as Zero;

const job = (key: string, priority: PrefetchPriority = "background"): PrefetchJob => ({
  key,
  priority,
  run: () => [],
});

interface HeldRelease {
  readonly id: string;
  readonly release: jest.Mock;
}

const fakeHolder = () => {
  const releases: Array<HeldRelease> = [];
  const hold = jest.fn((_zero: Zero, { key, priority }: PrefetchJob) => {
    const release = jest.fn();
    releases.push({ id: `${priority}:${key}`, release });
    return release;
  });
  const releasesOf = (id: string) =>
    releases.filter((held) => held.id === id).map(({ release }) => release);

  return { hold, releaseOf: (id: string) => releasesOf(id)[0], releasesOf };
};

describe("PrefetchJobSet", () => {
  it("holds new keys and releases keys that leave the list", () => {
    const holder = fakeHolder();
    const set = new PrefetchJobSet(holder);
    const zero = fakeZero();

    set.sync(zero, [job("a"), job("b")]);
    set.sync(zero, [job("b"), job("c")]);

    expect(holder.hold.mock.calls.map(([, { key }]) => key)).toEqual(["a", "b", "c"]);
    expect(holder.releaseOf("background:a")).toHaveBeenCalledTimes(1);
    expect(holder.releaseOf("background:b")).not.toHaveBeenCalled();
  });

  it("re-holds a key at its new priority before releasing the old hold", () => {
    const holder = fakeHolder();
    const set = new PrefetchJobSet(holder);
    const zero = fakeZero();

    set.sync(zero, [job("a")]);
    set.sync(zero, [job("a", "visible")]);

    expect(holder.hold).toHaveBeenCalledTimes(2);
    expect(holder.releaseOf("background:a")).toHaveBeenCalledTimes(1);
    expect(holder.releaseOf("visible:a")).not.toHaveBeenCalled();
  });

  it("starts over when zero changes", () => {
    const holder = fakeHolder();
    const set = new PrefetchJobSet(holder);

    set.sync(fakeZero(), [job("a")]);
    set.sync(fakeZero(), [job("a")]);

    const [first, second] = holder.releasesOf("background:a");

    expect(holder.hold).toHaveBeenCalledTimes(2);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it("releases everything", () => {
    const holder = fakeHolder();
    const set = new PrefetchJobSet(holder);

    set.sync(fakeZero(), [job("a"), job("b", "likely")]);
    const first = holder.releaseOf("background:a");
    const second = holder.releaseOf("likely:b");
    set.releaseAll();

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});
