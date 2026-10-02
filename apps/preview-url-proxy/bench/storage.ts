import { FileSystem, Path } from "@effect/platform";
import { Array, Console, Effect, Option } from "effect";

const DEFAULT_STORAGE_FILE = "preview-state.json";

export const resolveStorage = Effect.fn("bench.resolveStorage")(function* (
  explicit: Option.Option<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const benchResults = yield* path.fromFileUrl(new URL("../bench-results", import.meta.url));
  const storage = Option.match(explicit, {
    onNone: () => path.join(benchResults, DEFAULT_STORAGE_FILE),
    onSome: (file) => path.resolve(file),
  });
  const ancestors = Array.unfold(Option.some(path.dirname(benchResults)), (current) =>
    Option.map(
      current,
      (directory) =>
        [
          directory,
          Option.liftPredicate(path.dirname(directory), (parent) => parent !== directory),
        ] as const,
    ),
  );
  const worktree = yield* Effect.findFirst(ancestors, (directory) =>
    fs.exists(path.join(directory, ".git")),
  );
  const exposed =
    Option.exists(worktree, (root) => storage.startsWith(`${root}${path.sep}`)) &&
    !storage.startsWith(`${benchResults}${path.sep}`);

  yield* Console.warn(
    `Warning: ${storage} is inside the git worktree; keep preview sessions under ${benchResults} so they stay ignored.`,
  ).pipe(Effect.when(() => exposed));
  yield* fs.makeDirectory(path.dirname(storage), { recursive: true });

  return storage;
});
