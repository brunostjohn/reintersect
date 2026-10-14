import type { IrcSplit } from "#evals/structuring/irc/manifest";
import { createHash } from "node:crypto";
import { FileSystem, Path } from "@effect/platform";
import { ChatScriptSchema, validateScript } from "@reintersect/chat-structuring/script";
import { Array, Effect, Order, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { IRC_COMMIT, IRC_FILES } from "#evals/structuring/irc/manifest";

export const IRC_CACHE_DIRECTORY = "../../.claude/experiments/structuring-irc";

export class IrcCacheMissingError extends Schema.TaggedError<IrcCacheMissingError>()(
  "IrcCacheMissingError",
  { directory: Schema.String, message: Schema.String },
) {}

export class IrcScriptInvalidError extends Schema.TaggedError<IrcScriptInvalidError>()(
  "IrcScriptInvalidError",
  { file: Schema.String, issues: Schema.Array(Schema.String) },
) {}

export const sha256Of = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export const rawPath = (cacheDirectory: string, path: string) =>
  `${cacheDirectory}/raw/${IRC_COMMIT}/${path}`;

export const scriptsDirectory = (cacheDirectory: string, split: IrcSplit) =>
  `${cacheDirectory}/scripts/${split}`;

export const checkIrcCache = Effect.fn("evals.structuring.irc.check")(function* (
  cacheDirectory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const present = yield* Effect.filter(IRC_FILES, ({ path }) =>
    fileSystem.exists(rawPath(cacheDirectory, path)),
  );
  const mismatched = yield* Effect.filter(present, ({ path, sha256 }) =>
    Effect.map(
      fileSystem.readFile(rawPath(cacheDirectory, path)),
      (bytes) => sha256Of(bytes) !== sha256,
    ),
  );

  return {
    expected: IRC_FILES.length,
    present: present.length,
    mismatched: Array.map(mismatched, ({ path }) => path),
  };
});

export const loadIrcScripts = Effect.fn("evals.structuring.irc.load")(function* (
  cacheDirectory: string,
  split: IrcSplit,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = scriptsDirectory(cacheDirectory, split);
  const exists = yield* fileSystem.exists(directory);

  if (!exists) {
    return yield* new IrcCacheMissingError({
      directory,
      message: `No converted IRC ${split} scripts in ${directory}. Run \`pnpm evals structuring irc import\` first.`,
    });
  }

  const names = Array.sort(
    Array.filter(yield* fileSystem.readDirectory(directory), (name) => name.endsWith(".json")),
    Order.string,
  );

  return yield* Effect.forEach(names, (name) =>
    readJsonFixture(path.join(directory, name), ChatScriptSchema).pipe(
      Effect.flatMap((script) =>
        Effect.mapError(
          validateScript(script),
          ({ issues }) => new IrcScriptInvalidError({ file: name, issues }),
        ),
      ),
    ),
  );
});
