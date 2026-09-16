import { FileSystem } from "@effect/platform";
import { Cause, Clock, Duration, Effect, Exit, Option, Schedule } from "effect";
import { compose, requireLease } from "#compose";
import { createStackEnvironment } from "#environment";
import { ownershipToken } from "#ownership";
import { monitorPreviewAliases } from "#preview-aliases";
import { preparePreviewRuntime } from "#preview-runtime";
import { runCommand } from "#process";
import { normalizeProfiles, watcherFilters } from "#profiles";
import { findStackLease } from "#registry";
import {
  claimStackLifecycle,
  clearStackLifecycle,
  replaceStackLifecycle,
} from "#registry-lifecycle";
import { currentDatabaseHash } from "#source";
import {
  type ActiveStackRuntime,
  StackConfigurationError,
  type StackLease,
  type StackRuntime,
} from "#types";

const lifecycleFailure = (message: string) => new StackConfigurationError({ message });

export const waitForTmuxLifecycle = Effect.fn("devStack.waitForTmuxLifecycle")(
  function* (runtime: StackRuntime, token: string, tag: "TmuxRunning" | "TmuxStarting") {
    const lease = yield* findStackLease(runtime.stateDirectory, runtime.cwd);
    if (lease?.lifecycle?._tag === tag && lease.lifecycle.ownershipToken === token) {
      return lease.lifecycle;
    }
    if (lease?.lifecycle?._tag === "TmuxExited" && lease.lifecycle.ownershipToken === token) {
      return yield* lifecycleFailure("Stack watcher exited before becoming ready");
    }
    return yield* lifecycleFailure(`Waiting for stack lifecycle ${tag}`);
  },
  Effect.retry(Schedule.spaced(Duration.millis(50)).pipe(Schedule.intersect(Schedule.recurs(200)))),
);

const commandExitCode = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isSuccess(exit)) return 0;
  const failure = Option.getOrUndefined(Cause.failureOption(exit.cause));
  if (typeof failure !== "object" || failure === null || !("_tag" in failure)) return undefined;
  if (failure._tag !== "StackCommandError" || !("exitCode" in failure)) return undefined;
  return typeof failure.exitCode === "number" ? failure.exitCode : undefined;
};

const commandFailureBoundary = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isSuccess(exit)) return undefined;
  const failure = Option.getOrUndefined(Cause.failureOption(exit.cause));
  if (typeof failure !== "object" || failure === null || !("_tag" in failure)) return undefined;
  if (failure._tag !== "StackCommandError" || !("command" in failure)) return undefined;
  return typeof failure.command === "string" ? failure.command : undefined;
};

const tmuxExitedLifecycle = (
  lifecycle: Extract<ActiveStackRuntime, { readonly _tag: "TmuxRunning" }>,
  exit: Exit.Exit<unknown, unknown>,
) => ({
  _tag: "TmuxExited" as const,
  exitCode: commandExitCode(exit),
  failureBoundary: commandFailureBoundary(exit),
  ownershipToken: lifecycle.ownershipToken,
  paneId: lifecycle.paneId,
  profiles: lifecycle.profiles,
  sessionId: lifecycle.sessionId,
  sessionName: lifecycle.sessionName,
  windowName: lifecycle.windowName,
});

const monitorDatabaseInputs = Effect.fn("devStack.monitorDatabaseInputs")(
  (runtime: StackRuntime, lease: StackLease) => {
    if (!lease.source) return Effect.never;

    return Effect.sleep(Duration.seconds(1)).pipe(
      Effect.andThen(
        currentDatabaseHash(runtime).pipe(
          Effect.flatMap((databaseHash) =>
            databaseHash === lease.source?.databaseHash
              ? Effect.void
              : compose(runtime, lease, ["stop", "zero-cache"]).pipe(
                  Effect.zipRight(
                    lifecycleFailure(
                      "Database inputs changed; Zero was stopped. Run pnpm stack sync or pnpm stack reset.",
                    ),
                  ),
                ),
          ),
        ),
      ),
      Effect.forever,
    );
  },
);

export const devStack = Effect.fn("devStack.devStack")(function* (
  runtime: StackRuntime,
  requestedProfiles: ReadonlyArray<string>,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const profiles = yield* normalizeProfiles(requestedProfiles);
  const lease = yield* requireLease(runtime);
  const token = runtime.environment.REINTERSECT_STACK_OWNERSHIP_TOKEN;
  const createdAt = yield* Clock.currentTimeMillis;
  const tokenPath = `${runtime.stateDirectory}/supervisor-${lease.slug}-${runtime.pid}-${createdAt}.lock`;

  return yield* Effect.scoped(
    Effect.gen(function* () {
      yield* fileSystem.open(tokenPath, { flag: "wx" });

      const lifecycle = token
        ? yield* waitForTmuxLifecycle(runtime, token, "TmuxStarting").pipe(
            Effect.flatMap((starting) => {
              const running = {
                ...starting,
                _tag: "TmuxRunning" as const,
                cwd: runtime.cwd,
                pid: runtime.pid,
                profiles,
                tokenPath,
              };
              return replaceStackLifecycle({
                lifecycle: running,
                ownershipToken: token,
                stateDirectory: runtime.stateDirectory,
                worktreePath: runtime.cwd,
              }).pipe(Effect.as(running));
            }),
          )
        : yield* ownershipToken(runtime, lease).pipe(
            Effect.flatMap((foregroundToken) => {
              const foreground = {
                _tag: "Foreground" as const,
                cwd: runtime.cwd,
                ownershipToken: foregroundToken,
                pid: runtime.pid,
                profiles,
                tokenPath,
              };
              return claimStackLifecycle({
                lifecycle: foreground,
                stateDirectory: runtime.stateDirectory,
                worktreePath: runtime.cwd,
              }).pipe(Effect.as(foreground));
            }),
          );

      const finalize = (exit: Exit.Exit<unknown, unknown>) =>
        lifecycle._tag === "TmuxRunning"
          ? replaceStackLifecycle({
              lifecycle: tmuxExitedLifecycle(lifecycle, exit),
              ownershipToken: lifecycle.ownershipToken,
              stateDirectory: runtime.stateDirectory,
              worktreePath: runtime.cwd,
            })
          : clearStackLifecycle({
              ownershipToken: lifecycle.ownershipToken,
              stateDirectory: runtime.stateDirectory,
              worktreePath: runtime.cwd,
            });

      const watch = Effect.gen(function* () {
        const previewRuntime = profiles.includes("previews")
          ? yield* preparePreviewRuntime(runtime, lease)
          : undefined;
        const environment = previewRuntime ?? createStackEnvironment(lease, runtime.environment);

        if (previewRuntime !== undefined) {
          yield* monitorPreviewAliases({
            runtime,
            lease,
            serviceSecret: previewRuntime.STACK_PREVIEW_PROXY_SERVICE_SECRET,
          }).pipe(Effect.forkScoped);
        }

        if (profiles.includes("observability")) {
          yield* compose(runtime, lease, ["up", "-d", "jaeger"]);
        }

        yield* runCommand({
          command: "pnpm",
          args: [
            "exec",
            "turbo",
            "watch",
            "dev",
            ...(lifecycle._tag === "TmuxRunning" ? ["--ui=stream"] : []),
            ...watcherFilters(profiles).map((filter) => `--filter=${filter}`),
          ],
          cwd: runtime.cwd,
          environment,
        });
      });

      return yield* Effect.raceFirst(watch, monitorDatabaseInputs(runtime, lease)).pipe(
        Effect.onExit((exit) => finalize(exit).pipe(Effect.orDie)),
      );
    }).pipe(Effect.ensuring(fileSystem.remove(tokenPath, { force: true }).pipe(Effect.orDie))),
  );
});
