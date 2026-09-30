import type {
  ActiveStackRuntime,
  StackLease,
  StackProfile,
  StackRuntime,
  StackSource,
} from "#types";
import { Effect, Either } from "effect";
import { memoPort, previewPort, sharedPort } from "#identity";
import { commandExitCode, processIsAlive } from "#process";
import { normalizeProfiles } from "#profiles";
import { currentStackSource } from "#source";
import { stackIsPrepared } from "#stack";
import { inspectTmuxPane, verifyTmuxSession } from "#tmux-inspection";
import { watcherLogPath } from "#watcher-log";

const activeLifecycle = (lease: StackLease) =>
  lease.lifecycle?._tag === "Stopping" ? lease.lifecycle.previous : lease.lifecycle;

const requiredHostPorts = (lease: StackLease, profiles: ReadonlyArray<StackProfile>) =>
  [
    ["backend", lease.ports.dev.backend],
    ["worker", lease.ports.dev.worker],
    ["dashboard", lease.ports.dev.dashboard],
    ["shared", sharedPort(lease.ports.dev)],
    ...(profiles.includes("connect") ? [["connect", lease.ports.dev.connect] as const] : []),
    ...(profiles.includes("landing") ? [["landing", lease.ports.dev.landing] as const] : []),
    ...(profiles.includes("memo") ? [["memo", memoPort(lease.ports.dev)] as const] : []),
    ...(profiles.includes("mobile") ? [["mobile", lease.ports.dev.mobile] as const] : []),
    ...(profiles.includes("previews") ? [["previews", previewPort(lease.ports.dev)] as const] : []),
    ...(profiles.includes("observability") ? [["jaeger", lease.ports.dev.jaeger] as const] : []),
  ] as const;

export const hostServicesHealthy = Effect.fn("devStack.hostServicesHealthy")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  profiles: ReadonlyArray<StackProfile>,
) {
  const checks = yield* Effect.forEach(
    requiredHostPorts(lease, profiles),
    ([name, port]) =>
      commandExitCode({
        command: "lsof",
        args: ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN"],
        cwd: runtime.cwd,
      }).pipe(Effect.map((exitCode) => ({ listening: exitCode === 0, name, port }))),
    { concurrency: 8 },
  );
  return {
    healthy: checks.every((check) => check.listening),
    missing: checks.filter((check) => !check.listening),
  };
});

const sourceState = (recorded: StackSource | undefined, current: StackSource) => {
  if (!recorded) return "unrecorded" as const;
  if (recorded.databaseHash !== current.databaseHash) return "database-drifted" as const;
  if (recorded.head !== current.head || recorded.workspaceHash !== current.workspaceHash) {
    return "checkout-drifted" as const;
  }
  return "current" as const;
};

const tmuxWatcherState = Effect.fn("devStack.tmuxWatcherState")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  lifecycle: Extract<
    ActiveStackRuntime,
    { readonly _tag: "TmuxExited" | "TmuxRunning" | "TmuxStarting" }
  >,
) {
  if (lifecycle._tag === "TmuxExited") return "exited" as const;
  const verification = yield* verifyTmuxSession({ lease, lifecycle, runtime }).pipe(Effect.either);
  if (Either.isLeft(verification) || !verification.right) return "unverified" as const;

  const inspected = yield* inspectTmuxPane(runtime, lifecycle).pipe(Effect.either);
  if (Either.isLeft(inspected)) return "unknown" as const;
  if (inspected.right.dead) return "exited" as const;
  if (lifecycle._tag === "TmuxStarting") return "starting" as const;
  return (yield* processIsAlive(lifecycle.pid)) ? ("running" as const) : ("dead" as const);
});

const watcherState = Effect.fn("devStack.watcherState")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const lifecycle = activeLifecycle(lease);
  if (!lifecycle) return "stopped" as const;
  if (lifecycle._tag === "Preparing") return "preparing" as const;
  if (lifecycle._tag === "Foreground") {
    return (yield* processIsAlive(lifecycle.pid)) ? ("running" as const) : ("dead" as const);
  }
  if (lifecycle._tag === "TmuxClaimed") return "starting" as const;
  return yield* tmuxWatcherState(runtime, lease, lifecycle);
});

const e2eState = Effect.fn("devStack.e2eState")(function* (lease: StackLease) {
  if (!lease.e2eLifecycle) return { status: "free" as const };
  const alive = yield* processIsAlive(lease.e2eLifecycle.ownerPid);
  return {
    ownerPid: lease.e2eLifecycle.ownerPid,
    status: alive ? ("owned" as const) : ("stale" as const),
  };
});

export const inspectStackHealth = Effect.fn("devStack.inspectStackHealth")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const lifecycle = activeLifecycle(lease);
  const profiles = yield* normalizeProfiles(lifecycle?.profiles ?? []);
  const [currentSource, infrastructurePrepared, hostServices] = yield* Effect.all([
    currentStackSource(runtime),
    stackIsPrepared(runtime, lease).pipe(
      Effect.catchTag("StackCommandError", () => Effect.succeed(false)),
    ),
    hostServicesHealthy(runtime, lease, profiles),
  ]);
  const watcher = yield* watcherState(runtime, lease);
  const e2e = yield* e2eState(lease);

  return {
    checkout: sourceState(lease.source, currentSource),
    e2e,
    hostServices,
    infrastructure: infrastructurePrepared ? ("prepared" as const) : ("unprepared" as const),
    logPath: watcherLogPath(runtime, lease),
    watcher,
  };
});

export interface StackHealth {
  readonly checkout: "checkout-drifted" | "current" | "database-drifted" | "unrecorded";
  readonly e2e: {
    readonly ownerPid?: number;
    readonly status: "free" | "owned" | "stale";
  };
  readonly hostServices: {
    readonly healthy: boolean;
    readonly missing: ReadonlyArray<{
      readonly listening: boolean;
      readonly name: string;
      readonly port: number;
    }>;
  };
  readonly infrastructure: "prepared" | "unprepared";
  readonly logPath: string;
  readonly watcher:
    | "dead"
    | "exited"
    | "preparing"
    | "running"
    | "starting"
    | "stopped"
    | "unknown"
    | "unverified";
}
