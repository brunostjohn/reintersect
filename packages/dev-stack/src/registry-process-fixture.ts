import { FileSystem } from "@effect/platform";
import { BunContext, BunRuntime } from "@effect/platform-bun";
import { Effect } from "effect";
import { withRegistryLock } from "#registry-lock";
import { StackConfigurationError } from "#types";

const stateDirectory = process.env.STACK_REGISTRY_PROCESS_STATE;
const worktreePath = process.env.STACK_REGISTRY_PROCESS_WORKTREE;

const fixture = Effect.gen(function* () {
  if (!(stateDirectory && worktreePath)) {
    return yield* new StackConfigurationError({
      message: "Registry process fixture requires state and worktree paths",
    });
  }

  const fileSystem = yield* FileSystem.FileSystem;
  const resultPath = `${stateDirectory}/fixture-results.txt`;

  yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const exists = yield* fileSystem.exists(resultPath);
      const contents = exists ? yield* fileSystem.readFileString(resultPath) : "";
      yield* fileSystem.writeFileString(resultPath, `${contents}${worktreePath}\n`);
    }),
  );
});

fixture.pipe(Effect.provide(BunContext.layer), BunRuntime.runMain);
