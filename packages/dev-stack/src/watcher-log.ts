import type { StackLease, StackRuntime } from "#types";
import { FileSystem } from "@effect/platform";
import { Effect, Option } from "effect";
import { runCommand } from "#process";

export const watcherLogPath = (runtime: StackRuntime, lease: StackLease) =>
  `${runtime.stateDirectory}/watcher-${lease.slug}.log`;

export const shellQuotedPipeCommand = (path: string) =>
  `exec cat > '${path.replaceAll("'", "'\\''")}'`;

export const readWatcherLog = Effect.fn("devStack.readWatcherLog")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const path = watcherLogPath(runtime, lease);
  const exists = yield* fileSystem.exists(path);
  return exists ? Option.some(yield* fileSystem.readFileString(path)) : Option.none<string>();
});

export const followWatcherLog = Effect.fn("devStack.followWatcherLog")(
  (runtime: StackRuntime, lease: StackLease) =>
    runCommand({
      command: "tail",
      args: ["-n", "+1", "-f", watcherLogPath(runtime, lease)],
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
