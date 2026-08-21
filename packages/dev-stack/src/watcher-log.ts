import type { StackLease, StackRuntime } from "#types";
import { FileSystem } from "@effect/platform";
import { Effect, Option } from "effect";
import { readCommand, runCommand } from "#process";

export const watcherLogPath = (runtime: StackRuntime, lease: StackLease) =>
  `${runtime.stateDirectory}/watcher-${lease.slug}.log`;

export const shellQuotedPipeCommand = (path: string) =>
  `exec cat > '${path.replaceAll("'", "'\\''")}'`;

interface ReadWatcherLogOptions {
  readonly all: boolean;
  readonly lines: number;
}

export const readWatcherLog = Effect.fn("devStack.readWatcherLog")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  options: ReadWatcherLogOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const path = watcherLogPath(runtime, lease);
  const exists = yield* fileSystem.exists(path);
  if (!exists) return Option.none<string>();
  if (options.all) return Option.some(yield* fileSystem.readFileString(path));

  return Option.some(
    yield* readCommand({
      command: "tail",
      args: ["-n", String(options.lines), path],
      cwd: runtime.cwd,
    }),
  );
});

export const followWatcherLog = Effect.fn("devStack.followWatcherLog")(
  (runtime: StackRuntime, lease: StackLease, options: ReadWatcherLogOptions) =>
    runCommand({
      command: "tail",
      args: [
        "-n",
        options.all ? "+1" : String(options.lines),
        "-f",
        watcherLogPath(runtime, lease),
      ],
      cwd: runtime.cwd,
    }),
);

export const removeWatcherLog = Effect.fn("devStack.removeWatcherLog")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  yield* fileSystem.remove(watcherLogPath(runtime, lease), { force: true });
});
