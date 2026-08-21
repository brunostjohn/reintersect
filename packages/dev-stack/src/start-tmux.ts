import { Effect } from "effect";
import { requireLease } from "#compose";
import { waitForTmuxLifecycle } from "#development";
import { ownershipToken } from "#ownership";
import { processIsAlive } from "#process";
import { waitForHostServices } from "#profiles";
import {
  claimStackLifecycle,
  clearStackLifecycle,
  replaceStackLifecycle,
} from "#registry-lifecycle";
import { createTmuxSession, killTmuxSession, startTmuxPane } from "#tmux";
import { inspectTmuxPane, recoverClaimedTmuxSession, verifyTmuxSession } from "#tmux-inspection";
import {
  type ActiveStackRuntime,
  StackConfigurationError,
  type StackLease,
  type StackProfile,
  type StackRuntime,
} from "#types";

type TmuxLifecycle = Extract<
  ActiveStackRuntime,
  { readonly _tag: "TmuxExited" | "TmuxRunning" | "TmuxStarting" }
>;

const lifecycleFailure = (message: string) => new StackConfigurationError({ message });

export const exitedTmuxLifecycle = (lifecycle: TmuxLifecycle) => ({
  _tag: "TmuxExited" as const,
  exitCode: undefined,
  failureBoundary: undefined,
  ownershipToken: lifecycle.ownershipToken,
  paneId: lifecycle.paneId,
  profiles: lifecycle.profiles,
  sessionId: lifecycle.sessionId,
  sessionName: lifecycle.sessionName,
  windowName: lifecycle.windowName,
});

const markTmuxExited = Effect.fn("devStack.markTmuxExited")(
  (runtime: StackRuntime, lifecycle: TmuxLifecycle) =>
    replaceStackLifecycle({
      lifecycle: exitedTmuxLifecycle(lifecycle),
      ownershipToken: lifecycle.ownershipToken,
      stateDirectory: runtime.stateDirectory,
      worktreePath: runtime.cwd,
    }),
);

const clearClaim = Effect.fn("devStack.clearTmuxClaim")(
  (runtime: StackRuntime, claimToken: string) =>
    clearStackLifecycle({
      ownershipToken: claimToken,
      stateDirectory: runtime.stateDirectory,
      worktreePath: runtime.cwd,
    }),
);

export const launchTmux = Effect.fn("devStack.launchTmux")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  profiles: ReadonlyArray<StackProfile>,
) {
  const token = yield* ownershipToken(runtime, lease);
  const starting = yield* Effect.uninterruptible(
    Effect.gen(function* () {
      yield* claimStackLifecycle({
        lifecycle: {
          _tag: "TmuxClaimed",
          ownerPid: runtime.pid,
          ownershipToken: token,
          profiles,
          sessionName: lease.projectName,
          windowName: "dev",
        },
        stateDirectory: runtime.stateDirectory,
        worktreePath: runtime.cwd,
      });

      const created = yield* createTmuxSession({ lease, ownershipToken: token, runtime }).pipe(
        Effect.tapError(() => clearClaim(runtime, token)),
      );
      const createdStarting = { ...created, profiles };
      yield* replaceStackLifecycle({
        lifecycle: createdStarting,
        ownershipToken: token,
        stateDirectory: runtime.stateDirectory,
        worktreePath: runtime.cwd,
      }).pipe(
        Effect.tapError(() =>
          Effect.all(
            [killTmuxSession({ lifecycle: createdStarting, runtime }), clearClaim(runtime, token)],
            { discard: true, mode: "validate" },
          ),
        ),
      );
      return createdStarting;
    }),
  );
  yield* startTmuxPane({ lease, lifecycle: starting, profiles, runtime }).pipe(
    Effect.tapError(() => markTmuxExited(runtime, starting)),
  );
  const running = yield* waitForTmuxLifecycle(runtime, token, "TmuxRunning");
  yield* waitForHostServices(runtime, lease, profiles);
  return running;
});

export const continueStartingTmux = Effect.fn("devStack.continueStartingTmux")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  lifecycle: Extract<ActiveStackRuntime, { readonly _tag: "TmuxStarting" }>,
  profiles: ReadonlyArray<StackProfile>,
) {
  const verified = yield* verifyTmuxSession({ lease, lifecycle, runtime });
  if (!verified) return yield* lifecycleFailure("Starting tmux session failed ownership checks");

  const pane = yield* inspectTmuxPane(runtime, lifecycle);
  if (pane.dead || pane.command === "sleep") {
    yield* startTmuxPane({ lease, lifecycle, profiles, runtime }).pipe(
      Effect.tapError(() => markTmuxExited(runtime, lifecycle)),
    );
  }

  const running = yield* waitForTmuxLifecycle(runtime, lifecycle.ownershipToken, "TmuxRunning");
  yield* waitForHostServices(runtime, lease, profiles);
  return running;
});

export const resumeTmux = Effect.fn("devStack.resumeTmux")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  lifecycle: Extract<ActiveStackRuntime, { readonly _tag: "TmuxExited" }>,
  profiles: ReadonlyArray<StackProfile>,
) {
  const verified = yield* verifyTmuxSession({ lease, lifecycle, runtime });
  if (!verified) return yield* lifecycleFailure("Refusing to respawn an unverified tmux session");

  const starting = { ...lifecycle, _tag: "TmuxStarting" as const, profiles };
  yield* replaceStackLifecycle({
    lifecycle: starting,
    ownershipToken: lifecycle.ownershipToken,
    stateDirectory: runtime.stateDirectory,
    worktreePath: runtime.cwd,
  });
  yield* startTmuxPane({ lease, lifecycle: starting, profiles, runtime }).pipe(
    Effect.tapError(() => markTmuxExited(runtime, starting)),
  );
  const running = yield* waitForTmuxLifecycle(runtime, lifecycle.ownershipToken, "TmuxRunning");
  yield* waitForHostServices(runtime, lease, profiles);
  return running;
});

export const recoverClaimedTmux = Effect.fn("devStack.recoverClaimedTmux")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  claim: Extract<ActiveStackRuntime, { readonly _tag: "TmuxClaimed" }>,
  profiles: ReadonlyArray<StackProfile>,
) {
  const ownerAlive = yield* processIsAlive(claim.ownerPid);
  if (ownerAlive) {
    yield* waitForTmuxLifecycle(runtime, claim.ownershipToken, "TmuxRunning");
    yield* waitForHostServices(runtime, lease, profiles);
    return yield* requireLease(runtime);
  }

  const recovered = yield* recoverClaimedTmuxSession({ claim, lease, runtime });
  if (!recovered) {
    yield* clearClaim(runtime, claim.ownershipToken);
    yield* launchTmux(runtime, lease, profiles);
    return yield* requireLease(runtime);
  }

  yield* replaceStackLifecycle({
    lifecycle: recovered,
    ownershipToken: claim.ownershipToken,
    stateDirectory: runtime.stateDirectory,
    worktreePath: runtime.cwd,
  });
  yield* continueStartingTmux(runtime, lease, recovered, profiles);
  return yield* requireLease(runtime);
});
