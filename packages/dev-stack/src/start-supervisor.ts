import { Duration, Effect, Predicate } from "effect";
import { registerAliases, requireLease } from "#compose";
import { hostServicesHealthy } from "#health";
import { createStackUrls, sharedPort } from "#identity";
import { assertMaintenanceAvailable } from "#maintenance";
import { reclaimPorts } from "#ports";
import { processIsAlive } from "#process";
import { normalizeProfiles, profilesMatch, waitForHostServices } from "#profiles";
import { findStackLease, updateStackSource } from "#registry";
import { clearStackLifecycle, replaceStackLifecycle } from "#registry-lifecycle";
import { currentStackSource } from "#source";
import { stackIsPrepared, upStack } from "#stack";
import {
  continueStartingTmux,
  exitedTmuxLifecycle,
  launchTmux,
  recoverClaimedTmux,
  resumeTmux,
} from "#start-tmux";
import { stopStack } from "#stop-supervisor";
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

const reconcilePreparingOwner = Effect.fn("devStack.reconcilePreparingOwner")(function* (
  runtime: StackRuntime,
  lease: StackLease | undefined,
) {
  if (lease?.lifecycle?._tag !== "Preparing") return lease;
  if (yield* processIsAlive(lease.lifecycle.ownerPid)) {
    return yield* lifecycleFailure("Stack provisioning is active");
  }
  yield* clearStackLifecycle({
    ownershipToken: lease.lifecycle.ownershipToken,
    stateDirectory: runtime.stateDirectory,
    worktreePath: runtime.cwd,
  });
  return { ...lease, lifecycle: undefined };
});

const reconcileSource = Effect.fn("devStack.reconcileSource")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  profiles: ReadonlyArray<StackProfile>,
) {
  const source = yield* currentStackSource(runtime);
  if (!lease.source && lease.urls.dashboard === createStackUrls(lease.slug).dashboard) {
    return yield* updateStackSource({
      source,
      stateDirectory: runtime.stateDirectory,
      worktreePath: runtime.cwd,
    });
  }
  if (
    lease.urls.dashboard === createStackUrls(lease.slug).dashboard &&
    lease.source?.head === source.head &&
    lease.source?.workspaceHash === source.workspaceHash &&
    lease.source?.databaseHash === source.databaseHash
  ) {
    return lease;
  }
  if (lease.source && lease.source.databaseHash !== source.databaseHash) {
    return yield* lifecycleFailure(
      "Database schema inputs changed since this stack started. Run pnpm stack sync or pnpm stack reset.",
    );
  }

  const { lifecycle } = lease;
  if (lifecycle?._tag === "Stopping") {
    return yield* lifecycleFailure("Stack cannot restart while teardown is active");
  }
  if (lifecycle?._tag === "Foreground") {
    return yield* lifecycleFailure(
      `Checkout changed while foreground watcher ${lifecycle.pid} is active; stop it before restarting`,
    );
  }
  if (lifecycle?._tag === "TmuxClaimed" || lifecycle?._tag === "TmuxStarting") {
    return yield* lifecycleFailure(
      "Checkout changed while the stack is starting; retry after startup",
    );
  }
  if (lifecycle?._tag === "Preparing") {
    return yield* lifecycleFailure("Stack provisioning is active");
  }
  if (lifecycle?._tag === "TmuxRunning" && !profilesMatch(lifecycle.profiles, profiles)) {
    return yield* lifecycleFailure(
      `Stack is already running with profiles: ${lifecycle.profiles.join(", ") || "none"}`,
    );
  }
  if (lifecycle) {
    yield* stopStack(runtime, { retainLease: true, retainResources: true });
  }

  return yield* updateStackSource({
    source,
    stateDirectory: runtime.stateDirectory,
    worktreePath: runtime.cwd,
  });
});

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
  const hostServices = yield* hostServicesHealthy(runtime, lease, profiles);
  if (!hostServices.healthy) {
    yield* stopStack(runtime, { retainLease: true, retainResources: true });
    yield* launchTmux(runtime, lease, profiles);
    return yield* requireLease(runtime);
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

const launchOrJoinTmux = Effect.fn("devStack.launchOrJoinTmux")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  profiles: ReadonlyArray<StackProfile>,
) {
  return yield* launchTmux(runtime, lease, profiles).pipe(
    Effect.flatMap(() => requireLease(runtime)),
    Effect.catchTag("StackConfigurationError", (error) => {
      if (!error.message.startsWith("Stack already has an active")) return error;

      return requireLease(runtime).pipe(
        Effect.flatMap((current) =>
          current.lifecycle
            ? startRecordedTmux(runtime, current, current.lifecycle, profiles)
            : lifecycleFailure("Concurrent stack start lost lifecycle ownership"),
        ),
      );
    }),
  );
});

const startStackOnce = Effect.fn("devStack.startStackOnce")(function* (
  runtime: StackRuntime,
  requestedProfiles: ReadonlyArray<string>,
) {
  yield* assertMaintenanceAvailable(runtime);
  const profiles = yield* normalizeProfiles(requestedProfiles);
  const existing = yield* findStackLease(runtime.stateDirectory, runtime.cwd);
  yield* ensureTmuxAvailable(runtime);
  if (existing?.lifecycle?._tag === "Stopping") {
    return yield* lifecycleFailure("Stack cannot start while teardown is active");
  }
  const ownedExisting = yield* reconcilePreparingOwner(runtime, existing);
  if (
    ownedExisting &&
    ownedExisting.urls.dashboard !== createStackUrls(ownedExisting.slug).dashboard
  ) {
    yield* registerAliases(runtime, ownedExisting);
  }
  const reconciled = ownedExisting
    ? yield* reconcileSource(runtime, ownedExisting, profiles)
    : undefined;
  const prepared = reconciled ? yield* stackIsPrepared(runtime, reconciled) : false;
  if (reconciled?.lifecycle && !prepared) {
    yield* stopStack(runtime, { retainLease: true, retainResources: true });
  }
  const lease = reconciled && prepared ? reconciled : (yield* upStack(runtime)).lease;
  if (existing && prepared) yield* registerAliases(runtime, lease);
  const current = yield* requireLease(runtime);
  const { lifecycle } = current;

  if (!lifecycle) {
    return yield* launchOrJoinTmux(runtime, lease, profiles);
  }
  return yield* startRecordedTmux(runtime, lease, lifecycle, profiles);
});

const lifecycleOperationInProgress = (error: unknown) =>
  Predicate.isTagged(error, "StackConfigurationError") &&
  "message" in error &&
  typeof error.message === "string" &&
  (error.message === "Stack cannot start while teardown is active" ||
    error.message === "Stack teardown is already active" ||
    error.message.startsWith("Dev-stack maintenance is") ||
    error.message.startsWith("Stack provisioning is") ||
    error.message.includes("active Preparing lifecycle"));

const startAfterTeardown = (
  runtime: StackRuntime,
  requestedProfiles: ReadonlyArray<string>,
): ReturnType<typeof startStackOnce> =>
  Effect.suspend(() =>
    startStackOnce(runtime, requestedProfiles).pipe(
      Effect.catchIf(lifecycleOperationInProgress, () =>
        Effect.sleep(Duration.millis(50)).pipe(
          Effect.andThen(startAfterTeardown(runtime, requestedProfiles)),
        ),
      ),
    ),
  );

export const startStack = Effect.fn("devStack.startStack")(
  (runtime: StackRuntime, requestedProfiles: ReadonlyArray<string>) =>
    startAfterTeardown(runtime, requestedProfiles),
);

export const restartStack = Effect.fn("devStack.restartStack")(function* (
  runtime: StackRuntime,
  requestedProfiles: ReadonlyArray<string>,
) {
  const lease = yield* findStackLease(runtime.stateDirectory, runtime.cwd);
  if (!lease) return yield* startStack(runtime, requestedProfiles);

  const source = yield* currentStackSource(runtime);
  if (lease.source && lease.source.databaseHash !== source.databaseHash) {
    return yield* lifecycleFailure(
      "Database inputs changed since this stack started. Run pnpm stack sync or pnpm stack reset.",
    );
  }

  const active = lease.lifecycle?._tag === "Stopping" ? lease.lifecycle.previous : lease.lifecycle;
  const profiles = requestedProfiles.length === 0 ? (active?.profiles ?? []) : requestedProfiles;
  if (lease.urls.dashboard !== createStackUrls(lease.slug).dashboard) {
    yield* registerAliases(runtime, lease);
  }
  yield* stopStack(runtime, { retainLease: true, retainResources: true });
  yield* reclaimPorts({
    cwd: runtime.cwd,
    ports: [
      lease.ports.dev.backend,
      lease.ports.dev.worker,
      lease.ports.dev.dashboard,
      sharedPort(lease.ports.dev),
    ],
  });
  yield* updateStackSource({
    source,
    stateDirectory: runtime.stateDirectory,
    worktreePath: runtime.cwd,
  });
  return yield* startStack(runtime, profiles);
});
