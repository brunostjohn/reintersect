import { Duration, Effect, Schedule } from "effect";
import { ownershipToken } from "#ownership";
import {
  descendantProcessIds,
  processIsAlive,
  signalProcess,
  verifyManagedProcess,
} from "#process";
import { findStackLease, releaseStack } from "#registry";
import {
  claimStackTeardown,
  clearStackLifecycle,
  restoreStackLifecycle,
} from "#registry-lifecycle";
import { downStackResources } from "#stack";
import { killTmuxSession } from "#tmux";
import { recoverClaimedTmuxSession, tmuxSessionExists, verifyTmuxSession } from "#tmux-inspection";
import {
  type ActiveStackRuntime,
  StackConfigurationError,
  type StackLease,
  type StackLifecycle,
  type StackRuntime,
} from "#types";
import { removeWatcherLog } from "#watcher-log";

type TmuxLifecycle = Extract<
  ActiveStackRuntime,
  { readonly _tag: "TmuxExited" | "TmuxRunning" | "TmuxStarting" }
>;

const lifecycleFailure = (message: string) => new StackConfigurationError({ message });

const tmuxLifecycle = (lifecycle: StackLifecycle | undefined): TmuxLifecycle | undefined => {
  if (!lifecycle) return undefined;
  if (
    lifecycle._tag === "TmuxExited" ||
    lifecycle._tag === "TmuxRunning" ||
    lifecycle._tag === "TmuxStarting"
  ) {
    return lifecycle;
  }
  return undefined;
};

const processLifecycle = (
  lifecycle: StackLifecycle | undefined,
): Extract<ActiveStackRuntime, { readonly _tag: "Foreground" | "TmuxRunning" }> | undefined => {
  if (lifecycle?._tag === "Foreground" || lifecycle?._tag === "TmuxRunning") return lifecycle;
  return undefined;
};

const resolveTmuxLifecycle = Effect.fn("devStack.resolveTmuxLifecycle")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const direct = tmuxLifecycle(lease.lifecycle);
  if (direct) return direct;
  if (lease.lifecycle?._tag !== "TmuxClaimed") return undefined;
  return yield* recoverClaimedTmuxSession({ claim: lease.lifecycle, lease, runtime });
});

const waitForProcessExit = Effect.fn("devStack.waitForProcessExit")((pid: number) =>
  processIsAlive(pid).pipe(
    Effect.flatMap((alive) =>
      alive
        ? Effect.fail(lifecycleFailure(`Process ${pid} is still running`))
        : Effect.succeed(true),
    ),
    Effect.retry({
      schedule: Schedule.spaced(Duration.millis(100)).pipe(
        Schedule.intersect(Schedule.recurs(100)),
      ),
      while: (error) => error._tag === "StackConfigurationError",
    }),
    Effect.catchTag("StackConfigurationError", () => Effect.succeed(false)),
  ),
);

interface ManagedProcess {
  readonly cwd: string;
  readonly pid: number;
  readonly tokenPath: string;
}

export const stopManagedProcess = Effect.fn("devStack.stopManagedProcess")(function* (
  runtime: StackRuntime,
  lifecycle: ManagedProcess,
) {
  const managed = yield* verifyManagedProcess({
    cwd: runtime.cwd,
    expectedCwd: lifecycle.cwd,
    pid: lifecycle.pid,
    tokenPath: lifecycle.tokenPath,
  });
  if (managed._tag === "Missing") return;
  if (managed._tag === "IdentityMismatch") {
    return yield* lifecycleFailure("Supervisor process failed ownership checks");
  }

  const descendants = yield* descendantProcessIds(runtime.cwd, lifecycle.pid);
  yield* Effect.forEach(
    [...descendants, lifecycle.pid],
    (pid) => signalProcess({ pid, signal: "SIGTERM" }),
    { discard: true },
  );
  const stopped = yield* waitForProcessExit(lifecycle.pid);
  if (stopped) return;

  const stillManaged = yield* verifyManagedProcess({
    cwd: runtime.cwd,
    expectedCwd: lifecycle.cwd,
    pid: lifecycle.pid,
    tokenPath: lifecycle.tokenPath,
  });
  if (stillManaged._tag === "Missing") return;
  if (stillManaged._tag === "IdentityMismatch") {
    return yield* lifecycleFailure("Supervisor ownership changed while stopping");
  }

  const remainingDescendants = yield* descendantProcessIds(runtime.cwd, lifecycle.pid);
  yield* Effect.forEach(
    [...remainingDescendants, lifecycle.pid],
    (pid) => signalProcess({ pid, signal: "SIGKILL" }),
    { discard: true },
  );
  const killed = yield* waitForProcessExit(lifecycle.pid);
  if (!killed) return yield* lifecycleFailure("Supervisor did not exit after SIGKILL");
});

interface StopStackOptions {
  readonly retainLease?: boolean;
  readonly retainResources?: boolean;
}

export const stopStack = Effect.fn("devStack.stopStack")(function* (
  runtime: StackRuntime,
  options?: StopStackOptions,
) {
  const lease = yield* findStackLease(runtime.stateDirectory, runtime.cwd);
  if (!lease) return;

  const teardownToken = yield* ownershipToken(runtime, lease);
  const claimed = yield* claimStackTeardown({
    maintenanceToken: runtime.environment.REINTERSECT_STACK_MAINTENANCE_TOKEN,
    ownershipToken: teardownToken,
    stateDirectory: runtime.stateDirectory,
    worktreePath: runtime.cwd,
  });
  if (!claimed) return;

  const teardown = Effect.gen(function* () {
    const tmux = yield* resolveTmuxLifecycle(runtime, claimed);
    const tmuxExists = tmux ? yield* tmuxSessionExists(runtime, tmux.sessionId) : false;
    if (tmux && tmuxExists) {
      const verified = yield* verifyTmuxSession({ lease: claimed, lifecycle: tmux, runtime });
      if (!verified) return yield* lifecycleFailure("Refusing to stop an unverified tmux session");
    }

    const supervisor = processLifecycle(claimed.lifecycle);
    if (supervisor) yield* stopManagedProcess(runtime, supervisor);
    if (claimed.e2eLifecycle) {
      yield* stopManagedProcess(runtime, {
        cwd: claimed.e2eLifecycle.cwd,
        pid: claimed.e2eLifecycle.ownerPid,
        tokenPath: claimed.e2eLifecycle.tokenPath,
      });
    }

    if (!options?.retainResources) yield* downStackResources(runtime, claimed);
    if (tmux && tmuxExists) yield* killTmuxSession({ lifecycle: tmux, runtime });
    yield* options?.retainLease
      ? clearStackLifecycle({
          ownershipToken: teardownToken,
          stateDirectory: runtime.stateDirectory,
          worktreePath: runtime.cwd,
        })
      : releaseStack(runtime.stateDirectory, claimed.worktreePath);
    if (!options?.retainResources) yield* removeWatcherLog(runtime, claimed).pipe(Effect.ignore);
  });

  return yield* teardown.pipe(
    Effect.tapError(() =>
      restoreStackLifecycle({
        lifecycle: claimed.lifecycle,
        ownershipToken: teardownToken,
        stateDirectory: runtime.stateDirectory,
        worktreePath: runtime.cwd,
      }),
    ),
  );
});
