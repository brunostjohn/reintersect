import { FileSystem, Path } from "@effect/platform";
import { NodeContext, NodeRuntime } from "@effect/platform-node";
import { Effect } from "effect";
import { CONTRACT_SCHEMA_PATH, renderContractSchemas } from "#contract/index";

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const root = yield* path.fromFileUrl(new URL("..", import.meta.url));
  const target = path.join(root, CONTRACT_SCHEMA_PATH);

  yield* fs.makeDirectory(path.dirname(target), { recursive: true });
  yield* fs.writeFileString(target, renderContractSchemas());
  yield* Effect.log(`Wrote ${CONTRACT_SCHEMA_PATH}`);
});

program.pipe(Effect.provide(NodeContext.layer), NodeRuntime.runMain);
