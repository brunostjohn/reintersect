import { Command, FileSystem, Path } from "@effect/platform";
import { Array, Effect, Either, HashSet, Option, pipe, Schema } from "effect";
import { describeParseIssues } from "#evals/memory/production/payload";
import { ProductionCorpusError } from "#evals/memory/production/schemas";

export const PRODUCTION_MANIFEST_FILE = "manifest.json";

export const PRODUCTION_WINDOWS_DIRECTORY = "windows";

const JSON_EXTENSION = ".json";

const PARTIAL_SUFFIX = ".partial";

export class ProductionDirectoryError extends Schema.TaggedError<ProductionDirectoryError>()(
  "ProductionDirectoryError",
  { path: Schema.String, message: Schema.String },
) {}

export const ensureProductionIgnored = Effect.fn("evals.memory.production.ensureIgnored")(
  function* (directory: string) {
    const path = yield* Path.Path;

    const absolute = path.resolve(directory);
    const exitCode = yield* Command.make("git", "check-ignore", "-q", absolute).pipe(
      Command.exitCode,
      Effect.catchTags({
        BadArgument: () => Effect.succeed(-1),
        SystemError: () => Effect.succeed(-1),
      }),
    );

    if (exitCode !== 0) {
      return yield* new ProductionDirectoryError({
        path: absolute,
        message:
          "production-derived data may only be written under a git-ignored directory such as .claude/experiments/",
      });
    }

    return absolute;
  },
);

export const writeProductionJson = Effect.fn("evals.memory.production.writeJson")(function* (
  destination: string,
  value: unknown,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const temporary = `${destination}${PARTIAL_SUFFIX}`;

  yield* fileSystem.makeDirectory(path.dirname(destination), { recursive: true });
  yield* fileSystem.writeFileString(temporary, `${JSON.stringify(value, null, 2)}\n`);
  yield* fileSystem.rename(temporary, destination);
});

export interface ReadProductionJsonOptions<A, I> {
  readonly file: string;
  readonly schema: Schema.Schema<A, I>;
}

export const readProductionJson = Effect.fn("evals.memory.production.readJson")(function* <A, I>({
  file,
  schema,
}: ReadProductionJsonOptions<A, I>) {
  const fileSystem = yield* FileSystem.FileSystem;

  const contents = yield* fileSystem
    .readFileString(file)
    .pipe(
      Effect.mapError(() => new ProductionCorpusError({ message: `${file} could not be read` })),
    );

  return yield* pipe(
    Schema.decodeUnknownEither(Schema.parseJson(schema), { errors: "all" })(contents),
    Either.mapLeft(
      (error) => new ProductionCorpusError({ message: `${file}: ${describeParseIssues(error)}` }),
    ),
  );
});

export const productionJsonIds = Effect.fn("evals.memory.production.jsonIds")(function* (
  directory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const exists = yield* fileSystem.exists(directory);
  const names = exists ? yield* fileSystem.readDirectory(directory) : [];

  return Array.filterMap(names, (name) =>
    name.endsWith(JSON_EXTENSION)
      ? Option.some(name.slice(0, -JSON_EXTENSION.length))
      : Option.none(),
  );
});

export interface ReadProductionRecordsOptions<A, I> {
  readonly directory: string;
  readonly schema: Schema.Schema<A, I>;
  readonly windowIds: ReadonlyArray<string>;
}

export const readProductionRecords = Effect.fn("evals.memory.production.readRecords")(function* <
  A,
  I,
>({ directory, schema, windowIds }: ReadProductionRecordsOptions<A, I>) {
  const path = yield* Path.Path;

  const present = HashSet.fromIterable(yield* productionJsonIds(directory));

  return yield* Effect.forEach(
    Array.filter(windowIds, (id) => HashSet.has(present, id)),
    (id) => readProductionJson({ file: path.join(directory, `${id}.json`), schema }),
  );
});
