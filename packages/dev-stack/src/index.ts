import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext, BunRuntime } from "@effect/platform-bun";
import { Config, Console, Effect } from "effect";
import { runStackCli } from "#cli";
import { StackConfigurationError, type StackRuntime } from "#types";

const makeRuntime = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;

  const home = yield* Config.string("HOME");

  const xdgStateHome = yield* Config.string("XDG_STATE_HOME").pipe(
    Config.withDefault(join(home, ".local", "state")),
  );
  const stateDirectoryOverride = yield* Config.string("REINTERSECT_STACK_STATE_DIRECTORY").pipe(
    Config.withDefault(""),
  );
  const expectedWorktree = yield* Config.string("REINTERSECT_STACK_WORKTREE").pipe(
    Config.withDefault(""),
  );
  const tmux = yield* Config.string("TMUX").pipe(Config.withDefault(""));

  const cwd = yield* fileSystem.realPath(fileURLToPath(new URL("../../..", import.meta.url)));
  if (expectedWorktree && expectedWorktree !== cwd) {
    return yield* new StackConfigurationError({
      message: `Tmux worktree mismatch: expected ${expectedWorktree}, resolved ${cwd}`,
    });
  }

  return {
    cwd,
    stateDirectory: stateDirectoryOverride || join(xdgStateHome, "reintersect", "dev-stacks"),
    environment: { ...process.env, TMUX: tmux || undefined },
    pid: process.pid,
  } satisfies StackRuntime;
});

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

makeRuntime.pipe(
  Effect.flatMap((runtime) => runStackCli(runtime, process.argv.slice(2))),
  Effect.tapError((error) => Console.error(errorMessage(error))),
  Effect.provide(BunContext.layer),
  BunRuntime.runMain,
);
