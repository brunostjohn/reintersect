import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Fiber, Logger, TestClock } from "effect";
import { afterEach, vi } from "vitest";
import {
  DEFAULT_DRAIN_TIMEOUT,
  drainBackgroundJobs,
  installGracefulShutdown,
  resolveDrainTimeout,
  type ShutdownSignal,
  type SignalSource,
} from "./shutdown";

interface CapturedLog {
  level: string;
  message: unknown;
}

const DRAIN_TIMEOUT = Duration.seconds(30);

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

const makeFakeWorker = () => {
  const releases: Array<() => void> = [];
  const closing = new Promise<void>((resolve) => {
    releases.push(resolve);
  });

  return {
    close: vi.fn(() => closing),
    release: () => {
      for (const resolve of releases) resolve();
    },
  };
};

const makeFakeSignalSource = () => {
  const listeners = new Map<ShutdownSignal, Set<() => void>>();

  const source: SignalSource = {
    on: (signal, listener) =>
      listeners.set(signal, (listeners.get(signal) ?? new Set()).add(listener)),
    removeListener: (signal, listener) => listeners.get(signal)?.delete(listener),
  };

  return {
    ...source,
    emit: (signal: ShutdownSignal) => {
      for (const listener of listeners.get(signal) ?? []) listener();
    },
    listenerCount: (signal: ShutdownSignal) => listeners.get(signal)?.size ?? 0,
  };
};

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("drainBackgroundJobs", () => {
  it.effect("brackets a worker that closes inside the bound with the active job count", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];
      const worker = makeFakeWorker();
      const jobs = { active: 2 };

      worker.release();

      const drained = yield* drainBackgroundJobs({
        activeJobs: () => jobs.active,
        close: Effect.promise(() => worker.close()).pipe(
          Effect.tap(() =>
            Effect.sync(() => {
              jobs.active = 0;
            }),
          ),
        ),
        drainTimeout: DRAIN_TIMEOUT,
        signal: "SIGTERM",
      }).pipe(Effect.provide(captureLogs(logs)));

      expect(drained).toBe(true);
      expect(worker.close).toHaveBeenCalledOnce();
      expect(logs).toEqual([
        {
          level: "INFO",
          message: [
            "Draining background jobs before shutdown",
            {
              activeJobs: 2,
              drainTimeout: Duration.format(DRAIN_TIMEOUT),
              signal: "SIGTERM",
            },
          ],
        },
        {
          level: "INFO",
          message: [
            "Drained background jobs",
            { activeJobs: 2, drained: true, remainingJobs: 0, signal: "SIGTERM" },
          ],
        },
      ]);
    }),
  );

  it.effect("stops waiting for a worker that outlives the bound", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];
      const worker = makeFakeWorker();

      const fiber = yield* drainBackgroundJobs({
        activeJobs: () => 3,
        close: Effect.promise(() => worker.close()),
        drainTimeout: DRAIN_TIMEOUT,
        signal: "SIGINT",
      }).pipe(Effect.provide(captureLogs(logs)), Effect.fork);

      yield* TestClock.adjust(DRAIN_TIMEOUT);

      const drained = yield* Fiber.join(fiber);

      expect(drained).toBe(false);
      expect(worker.close).toHaveBeenCalledOnce();
      expect(logs.at(-1)?.message).toEqual([
        "Drained background jobs",
        { activeJobs: 3, drained: false, remainingJobs: 3, signal: "SIGINT" },
      ]);
    }),
  );
});

describe("resolveDrainTimeout", () => {
  it.effect("reads the bound from the environment", () =>
    Effect.gen(function* () {
      vi.stubEnv("WORKER_SHUTDOWN_DRAIN_TIMEOUT", "45 seconds");

      const timeout = yield* resolveDrainTimeout;

      expect(Duration.equals(timeout, Duration.seconds(45))).toBe(true);
    }),
  );

  it.effect("falls back to the default bound when the environment cannot be parsed", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];

      vi.stubEnv("WORKER_SHUTDOWN_DRAIN_TIMEOUT", "as long as it takes");

      const timeout = yield* resolveDrainTimeout.pipe(Effect.provide(captureLogs(logs)));

      expect(Duration.equals(timeout, DEFAULT_DRAIN_TIMEOUT)).toBe(true);
      expect(logs.at(-1)?.level).toBe("WARN");
    }),
  );

  it.effect("uses the default bound when the environment says nothing", () =>
    Effect.gen(function* () {
      const timeout = yield* resolveDrainTimeout;

      expect(Duration.equals(timeout, DEFAULT_DRAIN_TIMEOUT)).toBe(true);
    }),
  );
});

describe("installGracefulShutdown", () => {
  it("drains on the first signal and exits immediately on the second", async () => {
    const worker = makeFakeWorker();
    const exit = vi.fn();
    const signalSource = makeFakeSignalSource();

    const shutdown = installGracefulShutdown({
      activeJobs: () => 1,
      close: Effect.promise(() => worker.close()),
      drainTimeout: DRAIN_TIMEOUT,
      exit,
      signalSource,
    });

    expect(signalSource.listenerCount("SIGTERM")).toBe(1);
    expect(signalSource.listenerCount("SIGINT")).toBe(1);

    signalSource.emit("SIGTERM");
    await flush();

    expect(worker.close).toHaveBeenCalledOnce();
    expect(exit).not.toHaveBeenCalled();

    const draining = shutdown.handle("SIGINT");

    expect(exit).toHaveBeenNthCalledWith(1, 0);
    expect(worker.close).toHaveBeenCalledOnce();

    worker.release();
    await draining;

    expect(exit).toHaveBeenCalledTimes(2);
    expect(exit).toHaveBeenLastCalledWith(0);

    shutdown.remove();

    expect(signalSource.listenerCount("SIGTERM")).toBe(0);
    expect(signalSource.listenerCount("SIGINT")).toBe(0);
  });
});

describe("drain signal", () => {
  it("tells running jobs to drain before the workers start closing", async () => {
    vi.resetModules();

    try {
      const [effect, shutdownModule, drainModule] = await Promise.all([
        import("effect"),
        import("./shutdown"),
        import("#lib/jobs/drainSignal"),
      ]);
      const signalSource = makeFakeSignalSource();
      const signaledAtClose: boolean[] = [];

      const shutdown = shutdownModule.installGracefulShutdown({
        activeJobs: () => 1,
        close: drainModule.drainSignaled.pipe(
          effect.Effect.flatMap((signaled) =>
            effect.Effect.sync(() => {
              signaledAtClose.push(signaled);
            }),
          ),
        ),
        drainTimeout: effect.Duration.seconds(30),
        exit: vi.fn(),
        signalSource,
      });

      expect(effect.Effect.runSync(drainModule.drainSignaled)).toBe(false);

      await shutdown.handle("SIGTERM");

      expect(signaledAtClose).toEqual([true]);
      expect(effect.Effect.runSync(drainModule.drainSignaled)).toBe(true);

      shutdown.remove();
    } finally {
      vi.resetModules();
    }
  });
});
