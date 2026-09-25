import type { FileScan } from "#audit/types";
import { FileSystem, Path } from "@effect/platform";
import { Effect, Schema } from "effect";
import { isScanned, SCAN_ROOTS } from "#audit/files";
import { referencesOf } from "#audit/references";
import { scanSource } from "#audit/scan";

class SourceParseError extends Schema.TaggedError<SourceParseError>()("SourceParseError", {
  file: Schema.String,
  message: Schema.String,
}) {}

const COPY_PACKAGE = "packages/copy";

const SETTINGS_PATH = `${COPY_PACKAGE}/project.inlang/settings.json`;

const Settings = Schema.parseJson(
  Schema.Struct({
    baseLocale: Schema.String,
    "plugin.inlang.icu-messageformat-1": Schema.Struct({
      pathPattern: Schema.Array(Schema.String),
    }),
  }),
);

export const listSources = Effect.fn("audit.listSources")(function* (repoRoot: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const perRoot = yield* Effect.forEach(
    SCAN_ROOTS,
    (root) =>
      fs
        .readDirectory(path.join(repoRoot, root.root), { recursive: true })
        .pipe(
          Effect.map((entries) =>
            entries
              .filter((relative) => isScanned(root, relative))
              .map((relative) => `${root.root}/${relative}`),
          ),
        ),
    { concurrency: "unbounded" },
  );

  return perRoot.flat().sort();
});

export const scanFile = Effect.fn("audit.scanFile")(function* (repoRoot: string, file: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const source = yield* fs.readFileString(path.join(repoRoot, file));

  return yield* Effect.try({
    try: () => scanSource({ file, source }),
    catch: (cause) =>
      new SourceParseError({
        file,
        message: cause instanceof Error ? cause.message : String(cause),
      }),
  }).pipe(
    Effect.catchTag(
      "SourceParseError",
      (error): Effect.Effect<FileScan> =>
        Effect.succeed({
          findings: [
            {
              file,
              line: 1,
              column: 1,
              text: error.message,
              category: "parse",
              context: "file could not be parsed",
              ignored: false,
            },
          ],
          references: referencesOf(source),
        }),
    ),
  );
});

export const readReferences = Effect.fn("audit.readReferences")(function* (
  repoRoot: string,
  files: ReadonlyArray<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const sources = yield* Effect.forEach(files, (file) =>
    fs.readFileString(path.join(repoRoot, file)),
  );

  return sources.flatMap(referencesOf);
});

export const loadCatalog = Effect.fn("audit.loadCatalog")(function* (repoRoot: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const settings = yield* fs
    .readFileString(path.join(repoRoot, SETTINGS_PATH))
    .pipe(Effect.flatMap(Schema.decodeUnknown(Settings)));
  const directory = `${COPY_PACKAGE}/messages/${settings.baseLocale}`;
  const names = yield* fs.readDirectory(path.join(repoRoot, directory));
  const files = yield* Effect.forEach(
    names.filter((name) => name.endsWith(".json")).sort(),
    (name) =>
      fs
        .readFileString(path.join(repoRoot, directory, name))
        .pipe(Effect.map((content) => ({ path: `${directory}/${name}`, content }))),
    { concurrency: 16 },
  );

  return {
    settingsPath: SETTINGS_PATH,
    listed: settings["plugin.inlang.icu-messageformat-1"].pathPattern.map((pattern) =>
      path.join(COPY_PACKAGE, pattern.replaceAll("{locale}", settings.baseLocale)),
    ),
    files,
  };
});
