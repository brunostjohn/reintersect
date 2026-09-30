import type { RunMain } from "@effect/platform/Runtime";
import { makeRunMain } from "@effect/platform/Runtime";
import { Config, Duration, Effect, Fiber, MutableRef } from "effect";
import { activeJobCount } from "#lib/jobs/activeJobs";
import { signalDrain } from "#lib/jobs/drainSignal";

export const SHUTDOWN_SIGNALS = ["SIGINT", "SIGTERM"] as const;

export type ShutdownSignal = (typeof SHUTDOWN_SIGNALS)[number];

export const DEFAULT_DRAIN_TIMEOUT = Duration.seconds(30);

const KEEP_ALIVE_INTERVAL = 2 ** 31 - 1;

export const resolveDrainTimeout = Config.duration("WORKER_SHUTDOWN_DRAIN_TIMEOUT").pipe(
  Config.withDefault(DEFAULT_DRAIN_TIMEOUT),
  Effect.catchAll((error) =>
    Effect.logWarning("Ignoring an invalid WORKER_SHUTDOWN_DRAIN_TIMEOUT", error).pipe(
      Effect.as(DEFAULT_DRAIN_TIMEOUT),
    ),
  ),
);

export interface SignalSource {
  readonly on: (signal: ShutdownSignal, listener: () => void) => unknown;
  readonly removeListener: (signal: ShutdownSignal, listener: () => void) => unknown;
}

export interface DrainBackgroundJobsOptions {
  readonly activeJobs: () => number;
  readonly close: Effect.Effect<void>;
  readonly drainTimeout: Duration.Duration;
  readonly signal: ShutdownSignal;
}

export const drainBackgroundJobs = Effect.fn("worker.shutdown.drain")(function* ({
  activeJobs,
  close,
  drainTimeout,
  signal,
}: DrainBackgroundJobsOptions) {
  const waitedFor = activeJobs();

  yield* Effect.logInfo("Draining background jobs before shutdown", {
    activeJobs: waitedFor,
    drainTimeout: Duration.format(drainTimeout),
    signal,
  });

  const drained = yield* close.pipe(
    Effect.timeoutTo({
      duration: drainTimeout,
      onSuccess: () => true,
      onTimeout: () => false,
    }),
  );

  yield* Effect.logInfo("Drained background jobs", {
    activeJobs: waitedFor,
    drained,
    remainingJobs: activeJobs(),
    signal,
  });

  return drained;
});

export interface GracefulShutdownOptions {
  readonly activeJobs?: () => number;
  readonly close: Effect.Effect<void>;
  readonly drainTimeout: Duration.Duration;
  readonly exit: (code: number) => void;
  readonly signalSource?: SignalSource;
}

export const installGracefulShutdown = ({
  activeJobs = activeJobCount,
  close,
  drainTimeout,
  exit,
  signalSource = process,
}: GracefulShutdownOptions) => {
  const draining = MutableRef.make<Promise<void> | undefined>(undefined);

  const handle = (signal: ShutdownSignal) => {
    signalDrain();

    const pending = MutableRef.get(draining);

    if (pending !== undefined) {
      exit(0);
      return pending;
    }

    const started = Effect.runPromise(
      drainBackgroundJobs({ activeJobs, close, drainTimeout, signal }),
    ).then(
      () => exit(0),
      () => exit(1),
    );

    MutableRef.set(draining, started);

    return started;
  };

  const listeners = SHUTDOWN_SIGNALS.map(
    (signal) =>
      [
        signal,
        () => {
          void handle(signal);
        },
      ] as const,
  );

  for (const [signal, listener] of listeners) signalSource.on(signal, listener);

  return {
    handle,
    remove: () => {
      for (const [signal, listener] of listeners) signalSource.removeListener(signal, listener);
    },
  } as const;
};

export const runWorkerMain: RunMain = makeRunMain(({ fiber, teardown }) => {
  const keepAlive = setInterval(() => undefined, KEEP_ALIVE_INTERVAL);

  const shutdown = installGracefulShutdown({
    close: Fiber.interrupt(fiber).pipe(Effect.asVoid),
    drainTimeout: Effect.runSync(resolveDrainTimeout),
    exit: (code) => process.exit(code),
  });

  fiber.addObserver((exit) => {
    clearInterval(keepAlive);
    shutdown.remove();
    teardown(exit, (code) => {
      if (code !== 0) process.exit(code);
    });
  });
});
