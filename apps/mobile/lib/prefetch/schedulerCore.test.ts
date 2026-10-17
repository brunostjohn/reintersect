/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { PrefetchLimits } from "./schedulerCore";
import type { PrefetchJob, PrefetchPriority, Zero } from "./types";
import { PrefetchScheduler } from "./schedulerCore";

const LIMITS: PrefetchLimits = {
  waveSize: 2,
  waveGapMs: 250,
  maxInFlight: 4,
  maxHeld: 120,
  releaseGraceMs: 2000,
  inFlightTimeoutMs: 5000,
  intentHoldMs: 15_000,
};

const fakeZero = () => ({ closed: false }) as unknown as Zero;

interface FakeJobOptions {
  readonly priority?: PrefetchPriority;
  readonly complete?: Promise<unknown>;
}

const fakeJob = (key: string, { priority = "background", complete }: FakeJobOptions = {}) => {
  const cleanup = jest.fn();
  const run = jest.fn(() => [{ cleanup, complete }]);
  const job: PrefetchJob = { key, priority, run };

  return { job, run, cleanup };
};

const never = () => new Promise<void>(() => {});

const scheduler = (limits: Partial<PrefetchLimits> = {}) =>
  new PrefetchScheduler({ limits: { ...LIMITS, ...limits } });

const gatedScheduler = () => new PrefetchScheduler({ limits: LIMITS, startupGate: true });

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("priority and waves", () => {
  it("drains the strongest priority first, two jobs per wave, 250ms apart", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const background = fakeJob("background");
    const likely = fakeJob("likely", { priority: "likely" });
    const visible = fakeJob("visible", { priority: "visible" });

    prefetch.hold(zero, background.job);
    prefetch.hold(zero, likely.job);
    prefetch.hold(zero, visible.job);
    expect(visible.run).not.toHaveBeenCalled();

    jest.advanceTimersByTime(0);
    expect(visible.run).toHaveBeenCalledTimes(1);
    expect(likely.run).toHaveBeenCalledTimes(1);
    expect(background.run).not.toHaveBeenCalled();

    jest.advanceTimersByTime(249);
    expect(background.run).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(background.run).toHaveBeenCalledTimes(1);
  });

  it("keeps hold order within one priority", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const jobs = ["a", "b", "c", "d", "e"].map((key) => fakeJob(key));
    const ran: Array<string> = [];

    for (const { job } of jobs) {
      prefetch.hold(zero, {
        ...job,
        run: (current) => {
          ran.push(job.key);
          return job.run(current);
        },
      });
    }

    jest.advanceTimersByTime(0);
    expect(ran).toEqual(["a", "b"]);
    jest.advanceTimersByTime(250);
    expect(ran).toEqual(["a", "b", "c", "d"]);
    jest.advanceTimersByTime(250);
    expect(ran).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("runs intent synchronously, ahead of the queue and through a pause", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const queued = fakeJob("queued");
    const intent = fakeJob("intent");

    prefetch.markActive(800, "navigation");
    prefetch.hold(zero, queued.job);
    prefetch.intent(zero, intent.job);

    expect(intent.run).toHaveBeenCalledTimes(1);
    expect(queued.run).not.toHaveBeenCalled();
  });

  it("upgrades a queued job to intent and runs it at once", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const target = fakeJob("target");

    prefetch.hold(zero, target.job);
    prefetch.hold(zero, { ...target.job, priority: "intent" });

    expect(target.run).toHaveBeenCalledTimes(1);
  });
});

describe("pause and resume", () => {
  it("holds non-intent waves while the user is active and resumes afterwards", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const first = fakeJob("first");

    prefetch.markActive(800, "navigation");
    prefetch.hold(zero, first.job);

    jest.advanceTimersByTime(799);
    expect(first.run).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(first.run).toHaveBeenCalledTimes(1);
  });

  it("extends the pause while activity keeps arriving", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const first = fakeJob("first");

    prefetch.hold(zero, first.job);
    prefetch.markActive(200, "scroll");
    jest.advanceTimersByTime(150);
    prefetch.markActive(200, "scroll");
    jest.advanceTimersByTime(150);
    expect(first.run).not.toHaveBeenCalled();

    jest.advanceTimersByTime(50);
    expect(first.run).toHaveBeenCalledTimes(1);
  });
});

describe("in-flight cap", () => {
  it("stops starting waves at four jobs in flight until one completes", async () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const release = { done: (): void => undefined };
    const settled = new Promise<void>((resolve) => {
      release.done = resolve;
    });
    const jobs = [
      fakeJob("a", { complete: settled }),
      fakeJob("b", { complete: never() }),
      fakeJob("c", { complete: never() }),
      fakeJob("d", { complete: never() }),
      fakeJob("e", { complete: never() }),
    ];

    for (const { job } of jobs) prefetch.hold(zero, job);

    jest.advanceTimersByTime(1000);
    expect(prefetch.snapshot().inFlight).toBe(4);
    expect(jobs[4]?.run).not.toHaveBeenCalled();

    release.done();
    await jest.advanceTimersByTimeAsync(250);
    expect(jobs[4]?.run).toHaveBeenCalledTimes(1);
  });

  it("frees a slot when a preload never completes", () => {
    const prefetch = scheduler({ maxInFlight: 1, waveSize: 1 });
    const zero = fakeZero();
    const stuck = fakeJob("stuck", { complete: never() });
    const next = fakeJob("next");

    prefetch.hold(zero, stuck.job);
    prefetch.hold(zero, next.job);
    jest.advanceTimersByTime(4999);
    expect(next.run).not.toHaveBeenCalled();

    jest.advanceTimersByTime(2);
    expect(next.run).toHaveBeenCalledTimes(1);
  });
});

describe("dedupe and ref counting", () => {
  it("runs a shared key once and cleans up 2s after the last holder leaves", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const shared = fakeJob("shared");
    const releaseFirst = prefetch.hold(zero, shared.job);
    const releaseSecond = prefetch.hold(zero, shared.job);

    jest.advanceTimersByTime(0);
    expect(shared.run).toHaveBeenCalledTimes(1);

    releaseFirst();
    jest.advanceTimersByTime(5000);
    expect(shared.cleanup).not.toHaveBeenCalled();

    releaseSecond();
    jest.advanceTimersByTime(1999);
    expect(shared.cleanup).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(shared.cleanup).toHaveBeenCalledTimes(1);
  });

  it("re-mounts within the grace period without re-subscribing", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const shared = fakeJob("shared");
    const release = prefetch.hold(zero, shared.job);

    jest.advanceTimersByTime(0);
    release();
    jest.advanceTimersByTime(1000);
    prefetch.hold(zero, shared.job);
    jest.advanceTimersByTime(10_000);

    expect(shared.run).toHaveBeenCalledTimes(1);
    expect(shared.cleanup).not.toHaveBeenCalled();
  });

  it("drops a queued job whose holders all leave before it runs", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const dropped = fakeJob("dropped");

    prefetch.hold(zero, dropped.job)();
    jest.advanceTimersByTime(1000);

    expect(dropped.run).not.toHaveBeenCalled();
    expect(prefetch.snapshot().held).toBe(0);
  });

  it("holds an intent for 15s and refreshes it on repeat", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const intent = fakeJob("intent");

    prefetch.intent(zero, intent.job);
    jest.advanceTimersByTime(10_000);
    prefetch.intent(zero, intent.job);
    jest.advanceTimersByTime(14_999 + LIMITS.releaseGraceMs);
    expect(intent.cleanup).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(intent.run).toHaveBeenCalledTimes(1);
    expect(intent.cleanup).toHaveBeenCalledTimes(1);
  });
});

describe("eviction", () => {
  it("evicts the weakest, oldest job past the held cap and never an intent first", () => {
    const prefetch = scheduler({ maxHeld: 3 });
    const zero = fakeZero();
    const intent = fakeJob("intent");
    const olderBackground = fakeJob("older-background");
    const likely = fakeJob("likely", { priority: "likely" });
    const newerBackground = fakeJob("newer-background");

    prefetch.intent(zero, intent.job);
    prefetch.hold(zero, olderBackground.job);
    prefetch.hold(zero, likely.job);
    jest.advanceTimersByTime(0);
    prefetch.hold(zero, newerBackground.job);

    expect(olderBackground.cleanup).toHaveBeenCalledTimes(1);
    expect(intent.cleanup).not.toHaveBeenCalled();
    expect(likely.cleanup).not.toHaveBeenCalled();
    expect(prefetch.snapshot().held).toBe(3);
  });

  it("evicts released jobs waiting out their grace period before held ones", () => {
    const prefetch = scheduler({ maxHeld: 2 });
    const zero = fakeZero();
    const released = fakeJob("released", { priority: "visible" });
    const held = fakeJob("held");
    const incoming = fakeJob("incoming");

    const release = prefetch.hold(zero, released.job);
    prefetch.hold(zero, held.job);
    jest.advanceTimersByTime(0);
    release();
    prefetch.hold(zero, incoming.job);

    expect(released.cleanup).toHaveBeenCalledTimes(1);
    expect(held.cleanup).not.toHaveBeenCalled();
  });
});

describe("zero changes", () => {
  it("releases everything bound to the previous zero and ignores its stale holders", () => {
    const prefetch = scheduler();
    const before = fakeZero();
    const after = fakeZero();
    const old = fakeJob("old");
    const queued = fakeJob("queued");
    const fresh = fakeJob("fresh");

    prefetch.hold(before, old.job);
    jest.advanceTimersByTime(0);
    prefetch.hold(before, queued.job);
    prefetch.hold(after, fresh.job);

    expect(old.cleanup).toHaveBeenCalledTimes(1);

    prefetch.hold(before, queued.job);
    jest.advanceTimersByTime(1000);
    expect(queued.run).not.toHaveBeenCalled();
    expect(fresh.run).toHaveBeenCalledWith(after);
  });

  it("releases everything on unbind", () => {
    const prefetch = scheduler();
    const zero = fakeZero();
    const held = fakeJob("held");
    const queued = fakeJob("queued");

    prefetch.hold(zero, held.job);
    jest.advanceTimersByTime(0);
    prefetch.hold(zero, queued.job);
    prefetch.unbind(zero);
    jest.advanceTimersByTime(1000);

    expect(held.cleanup).toHaveBeenCalledTimes(1);
    expect(queued.run).not.toHaveBeenCalled();
    expect(prefetch.snapshot().held).toBe(0);
  });

  it("unbinds instead of running against a closed zero", () => {
    const prefetch = scheduler();
    const zero = { closed: true } as unknown as Zero;
    const job = fakeJob("job");

    prefetch.hold(zero, job.job);
    jest.advanceTimersByTime(1000);

    expect(job.run).not.toHaveBeenCalled();
    expect(prefetch.snapshot().held).toBe(0);
  });
});

describe("startup gate", () => {
  it("holds every non-intent level until startup idle, while intent still runs", () => {
    const prefetch = gatedScheduler();
    const zero = fakeZero();
    const visible = fakeJob("visible", { priority: "visible" });
    const likely = fakeJob("likely", { priority: "likely" });
    const intent = fakeJob("intent");

    prefetch.hold(zero, visible.job);
    prefetch.hold(zero, likely.job);
    prefetch.intent(zero, intent.job);
    jest.advanceTimersByTime(10_000);

    expect(intent.run).toHaveBeenCalledTimes(1);
    expect(visible.run).not.toHaveBeenCalled();
    expect(likely.run).not.toHaveBeenCalled();

    prefetch.openStartupGate(zero);
    jest.advanceTimersByTime(0);
    expect(visible.run).toHaveBeenCalledTimes(1);
    expect(likely.run).toHaveBeenCalledTimes(1);
  });

  it("closes again for a new zero until it is reopened", () => {
    const prefetch = gatedScheduler();
    const before = fakeZero();
    const after = fakeZero();
    const job = fakeJob("job");

    prefetch.openStartupGate(before);
    prefetch.hold(after, job.job);
    jest.advanceTimersByTime(1000);
    expect(job.run).not.toHaveBeenCalled();

    prefetch.openStartupGate(after);
    jest.advanceTimersByTime(0);
    expect(job.run).toHaveBeenCalledWith(after);
  });
});
