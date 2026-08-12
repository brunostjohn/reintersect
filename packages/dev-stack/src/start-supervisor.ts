import { Effect } from "effect";
import { registerAliases, requireLease } from "#compose";
import { processIsAlive } from "#process";
import { normalizeProfiles, profilesMatch, waitForHostServices } from "#profiles";
import { findStackLease } from "#registry";
import { clearStackLifecycle, replaceStackLifecycle } from "#registry-lifecycle";
import { stackIsPrepared, upStack } from "#stack";
import {
  continueStartingTmux,
  exitedTmuxLifecycle,
  launchTmux,
  recoverClaimedTmux,
  resumeTmux,
} from "#start-tmux";
import { ensureTmuxAvailable, inspectTmuxPane, verifyTmuxSession } from "#tmux-inspection";
import {
  type ActiveStackRuntime,
  StackConfigurationError,
  type StackLease,
  type StackLifecycle,
  type StackProfile,
  type StackRuntime,
} from "#types";

const lifecycleFailure = (message: string) => new StackConfigurationError({ message });

const startRunningTmux = Effect.fn("devStack.startRunningTmux")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  lifecycle: Extract<ActiveStackRuntime, { readonly _tag: "TmuxRunning" }>,
  profiles: ReadonlyArray<StackProfile>,
) {
  const verified = yield* verifyTmuxSession({ lease, lifecycle, runtime });
  if (!verified) return yield* lifecycleFailure("Active tmux session failed ownership checks");

  const pane = yield* inspectTmuxPane(runtime, lifecycle);
  if (pane.dead) {
    const exited = { ...exitedTmuxLifecycle(lifecycle), exitCode: pane.exitCode };
    yield* replaceStackLifecycle({
      lifecycle: exited,
      ownershipToken: lifecycle.ownershipToken,
      stateDirectory: runtime.stateDirectory,
      worktreePath: runtime.cwd,
    });
    yield* resumeTmux(runtime, lease, exited, profiles);
    return yield* requireLease(runtime);
  }
  if (!profilesMatch(lifecycle.profiles, profiles)) {
    return yield* lifecycleFailure(
      `Stack is already running with profiles: ${lifecycle.profiles.join(", ") || "none"}`,
    );
  }
  yield* waitForHostServices(runtime, lease, profiles);
  return yield* requireLease(runtime);
});

const startRecordedTmux = Effect.fn("devStack.startRecordedTmux")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  lifecycle: StackLifecycle,
  profiles: ReadonlyArray<StackProfile>,
) {
  if (lifecycle._tag === "TmuxExited") {
    yield* resumeTmux(runtime, lease, lifecycle, profiles);
    return yield* requireLease(runtime);
  }
  if (lifecycle._tag === "TmuxRunning") {
    return yield* startRunningTmux(runtime, lease, lifecycle, profiles);
  }
  if (lifecycle._tag === "TmuxStarting") {
    if (!profilesMatch(lifecycle.profiles, profiles)) {
      return yield* lifecycleFailure("Stack is already starting with different profiles");
    }
    yield* continueStartingTmux(runtime, lease, lifecycle, profiles);
    return yield* requireLease(runtime);
  }
  if (lifecycle._tag === "TmuxClaimed") {
    if (!profilesMatch(lifecycle.profiles, profiles)) {
      return yield* lifecycleFailure("Stack is already starting with different profiles");
    }
    return yield* recoverClaimedTmux(runtime, lease, lifecycle, profiles);
  }
  if (lifecycle._tag === "Foreground") {
    const alive = yield* processIsAlive(lifecycle.pid);
    if (alive) {
      return yield* lifecycleFailure(
        `Stack is running a foreground watcher (pid ${lifecycle.pid}); stop it first`,
      );
    }
    yield* clearStackLifecycle({
      ownershipToken: lifecycle.ownershipToken,
      stateDirectory: runtime.stateDirectory,
      worktreePath: runtime.cwd,
    });
    yield* launchTmux(runtime, lease, profiles);
    return yield* requireLease(runtime);
  }

  return yield* lifecycleFailure("Stack cannot start while teardown is active");
});

export const startStack = Effect.fn("devStack.startStack")(function* (
  runtime: StackRuntime,
  requestedProfiles: ReadonlyArray<string>,
) {
  yield* ensureTmuxAvailable(runtime);
  const profiles = yield* normalizeProfiles(requestedProfiles);
  const existing = yield* findStackLease(runtime.stateDirectory, runtime.cwd);
  if (existing?.lifecycle?._tag === "Stopping") {
    return yield* lifecycleFailure("Stack cannot start while teardown is active");
  }
  const prepared = existing ? yield* stackIsPrepared(runtime, existing) : false;
  const lease = existing && prepared ? existing : (yield* upStack(runtime)).lease;
  if (existing && prepared) yield* registerAliases(runtime, lease);
  const current = yield* requireLease(runtime);
  const { lifecycle } = current;

  if (!lifecycle) {
    yield* launchTmux(runtime, lease, profiles);
    return yield* requireLease(runtime);
  }
  return yield* startRecordedTmux(runtime, lease, lifecycle, profiles);
});
