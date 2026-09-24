import { FileSystem } from "@effect/platform";
import { Effect } from "effect";
import { compose, readCompose, requireLease } from "#compose";
import { createPrismaEnvironment, createStackEnvironment } from "#environment";
import { stackLogSummary } from "#output";
import { processIsAlive, runCommand } from "#process";
import { releaseStack } from "#registry";
import { downStackResources } from "#stack";
import { stopManagedProcess } from "#stop-supervisor";
import { killTmuxSession } from "#tmux";
import { recoverClaimedTmuxSession, tmuxSessionExists, verifyTmuxSession } from "#tmux-inspection";
import {
  type ActiveStackRuntime,
  StackConfigurationError,
  type StackLease,
  type StackRuntime,
} from "#types";
import { removeWatcherLog } from "#watcher-log";

const mutatesDatabaseSchema = (command: ReadonlyArray<string>) => {
  const prisma = command.indexOf("prisma");
  const prismaArgs = prisma < 0 ? [] : command.slice(prisma + 1);
  const prismaMutation =
    (prismaArgs[0] === "db" && prismaArgs[1] === "push") || prismaArgs[0] === "migrate";
  const packageScriptMutation = command.some(
    (argument) =>
      argument === "db:push" ||
      argument === "db:pushseed" ||
      argument === "db:deploy" ||
      argument === "db:migrate" ||
      argument.startsWith("db:migrate:") ||
      argument.startsWith("migrate:"),
  );
  return prismaMutation || packageScriptMutation;
};

const runsPrisma = (command: ReadonlyArray<string>) =>
  command.includes("prisma") || command.some((argument) => argument.startsWith("db:"));

export const execInStack = Effect.fn("devStack.execInStack")(function* (
  runtime: StackRuntime,
  command: ReadonlyArray<string>,
) {
  const lease = yield* requireLease(runtime);
  const [executable, ...args] = command;
  if (!executable) {
    return yield* new StackConfigurationError({ message: "stack exec requires a command" });
  }
  if (mutatesDatabaseSchema(command)) {
    return yield* new StackConfigurationError({
      message:
        "Schema mutation is blocked while Zero may be active. Use pnpm stack sync or pnpm stack reset.",
    });
  }

  yield* runCommand({
    command: executable,
    args,
    cwd: runtime.cwd,
    environment: runsPrisma(command)
      ? createPrismaEnvironment(lease, runtime.environment)
      : createStackEnvironment(lease, runtime.environment),
  });
});

export const stackLogs = Effect.fn("devStack.stackLogs")(
  (runtime: StackRuntime, args: ReadonlyArray<string>) =>
    requireLease(runtime).pipe(
      Effect.flatMap((lease) => compose(runtime, lease, ["logs", ...args])),
    ),
);

export const stackLogsJson = Effect.fn("devStack.stackLogsJson")(
  (runtime: StackRuntime, args: ReadonlyArray<string>) =>
    requireLease(runtime).pipe(
      Effect.flatMap((lease) =>
        readCompose(runtime, lease, ["logs", "--no-color", ...args]).pipe(
          Effect.map((output) => stackLogSummary(lease, output)),
        ),
      ),
    ),
);

export const tunnelStack = Effect.fn("devStack.tunnelStack")(function* (
  runtime: StackRuntime,
  provider: string,
) {
  const lease = yield* requireLease(runtime);
  if (provider !== "ngrok") {
    return yield* new StackConfigurationError({
      message: `Unsupported tunnel provider: ${provider}`,
    });
  }

  yield* runCommand({
    command: "ngrok",
    args: ["http", lease.urls.api, "--host-header=rewrite"],
    cwd: runtime.cwd,
    environment: createStackEnvironment(lease, runtime.environment),
  });
});

const lifecyclePid = (lease: StackLease) => {
  const { lifecycle } = lease;
  if (lifecycle?._tag === "Foreground" || lifecycle?._tag === "TmuxRunning") {
    return lifecycle.pid;
  }
  return lease.ownerPid;
};

export const staleLeases = Effect.fn("devStack.staleLeases")(function* (
  leases: ReadonlyArray<StackLease>,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  return yield* Effect.filter(leases, (lease) =>
    fileSystem
      .exists(lease.worktreePath)
      .pipe(
        Effect.flatMap((exists) =>
          exists
            ? Effect.succeed(false)
            : processIsAlive(lifecyclePid(lease)).pipe(Effect.map((alive) => !alive)),
        ),
      ),
  );
});

type TmuxLifecycle = Extract<
  ActiveStackRuntime,
  { readonly _tag: "TmuxExited" | "TmuxRunning" | "TmuxStarting" }
>;

const leaseTmuxLifecycle = (lease: StackLease): TmuxLifecycle | undefined => {
  const lifecycle =
    lease.lifecycle?._tag === "Stopping" ? lease.lifecycle.previous : lease.lifecycle;
  if (
    lifecycle?._tag === "TmuxExited" ||
    lifecycle?._tag === "TmuxRunning" ||
    lifecycle?._tag === "TmuxStarting"
  ) {
    return lifecycle;
  }
  return undefined;
};

export const destroyLease = Effect.fn("devStack.destroyLease")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const activeLifecycle =
    lease.lifecycle?._tag === "Stopping" ? lease.lifecycle.previous : lease.lifecycle;
  if (activeLifecycle?._tag === "Foreground") {
    yield* stopManagedProcess(runtime, activeLifecycle);
  }
  if (lease.e2eLifecycle) {
    yield* stopManagedProcess(runtime, {
      cwd: lease.e2eLifecycle.cwd,
      pid: lease.e2eLifecycle.ownerPid,
      tokenPath: lease.e2eLifecycle.tokenPath,
    });
  }
  const tmux =
    leaseTmuxLifecycle(lease) ??
    (lease.lifecycle?._tag === "TmuxClaimed"
      ? yield* recoverClaimedTmuxSession({ claim: lease.lifecycle, lease, runtime })
      : undefined);
  const tmuxExists = tmux ? yield* tmuxSessionExists(runtime, tmux.sessionId) : false;
  if (tmux && tmuxExists) {
    const verified = yield* verifyTmuxSession({ lease, lifecycle: tmux, runtime });
    if (!verified) {
      return yield* new StackConfigurationError({
        message: `Refusing to garbage-collect unverified tmux session ${tmux.sessionName}`,
      });
    }
  }

  yield* downStackResources(runtime, lease);
  if (tmux && tmuxExists) yield* killTmuxSession({ lifecycle: tmux, runtime });
  yield* releaseStack(runtime.stateDirectory, lease.worktreePath);
  yield* removeWatcherLog(runtime, lease).pipe(Effect.ignore);
});
