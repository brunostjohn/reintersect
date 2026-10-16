import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { APP_ENTRY_CANDIDATES, BUILD_DIRECTORY, DEV_DIRECTORY, DEV_VARS_FILE } from "./constants";
import { CliEnvironment } from "./environment";
import { CliEntryNotFoundError } from "./errors";

export interface CliProject {
  readonly root: string;
  readonly entry: string;
  readonly buildDirectory: string;
  readonly devDirectory: string;
}

const PackageJsonSchema = Schema.parseJson(
  Schema.Struct({
    reintersect: Schema.optional(Schema.Struct({ entry: Schema.optional(Schema.String) })),
  }),
);

const DEV_VAR_LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u;

const unquote = (value: string) => value.replace(/^(["'])(.*)\1$/u, "$2");

export const parseDevVars = (text: string) =>
  Object.fromEntries(
    Array.filterMap(text.split(/\r?\n/u), (line) =>
      pipe(
        Option.fromNullable(DEV_VAR_LINE.exec(line)),
        Option.filter(() => !line.trimStart().startsWith("#")),
        Option.map(([, key = "", value = ""]) => [key, unquote(value)] as const),
      ),
    ),
  );

const configuredEntry = Effect.fn("cli.project.configuredEntry")(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const text = yield* fs.readFileString(path.join(root, "package.json")).pipe(Effect.option);

  return pipe(
    text,
    Option.flatMap(Schema.decodeUnknownOption(PackageJsonSchema)),
    Option.flatMap(({ reintersect }) => Option.fromNullable(reintersect?.entry)),
  );
});

export const resolveProject = Effect.fn("cli.project.resolve")(function* (
  entry: Option.Option<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const environment = yield* CliEnvironment;

  const root = environment.cwd;
  const configured = yield* configuredEntry(root);
  const candidates = Option.match(
    Option.orElse(entry, () => configured),
    {
      onNone: (): ReadonlyArray<string> => APP_ENTRY_CANDIDATES,
      onSome: (chosen) => [chosen],
    },
  );
  const found = yield* Effect.findFirst(candidates, (candidate) =>
    fs.exists(path.resolve(root, candidate)).pipe(Effect.orElseSucceed(() => false)),
  );

  return yield* Option.match(found, {
    onNone: () => Effect.fail(new CliEntryNotFoundError({ candidates: [...candidates] })),
    onSome: (relative) =>
      Effect.succeed({
        root,
        entry: path.resolve(root, relative),
        buildDirectory: path.join(root, BUILD_DIRECTORY),
        devDirectory: path.join(root, DEV_DIRECTORY),
      } satisfies CliProject),
  });
});

export const readDevVars = Effect.fn("cli.project.readDevVars")(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const text = yield* fs.readFileString(path.join(root, DEV_VARS_FILE)).pipe(Effect.option);

  return Option.match(text, { onNone: (): Record<string, string> => ({}), onSome: parseDevVars });
});
