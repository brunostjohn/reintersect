import { FileSystem, Path } from "@effect/platform";
import { Array, Config, Duration, Effect, Order, pipe, Schedule, Schema } from "effect";

export class EvalCorpusError extends Schema.TaggedError<EvalCorpusError>()("EvalCorpusError", {
  message: Schema.String,
}) {}

const RETRY_DELAY_CAP = Duration.seconds(20);
const RETRY_TOTAL_BUDGET = Duration.minutes(6);
const TRANSIENT_MODEL_FAILURE =
  /\b(429|500|502|503|504)\b|rate.?limit|too many requests|timeout|timed out|ECONNRESET|EPIPE|socket hang up|fetch failed/i;

export const isTransientModelFailure = (error: unknown) =>
  TRANSIENT_MODEL_FAILURE.test(String(error));

export const EVAL_MODEL_RETRY = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.union(Schedule.spaced(RETRY_DELAY_CAP)),
  Schedule.jitteredWith({ min: 0.8, max: 1.2 }),
  Schedule.upTo(RETRY_TOTAL_BUDGET),
  Schedule.whileInput(isTransientModelFailure),
);

export const evalCorpusConcurrency = Config.integer("DECISION_EVAL_CONCURRENCY").pipe(
  Config.withDefault(8),
  Config.map((value) => Math.min(Math.max(value, 1), 16)),
);

const evalCorpusOnly = Config.string("DECISION_EVAL_ONLY").pipe(
  Config.map((value) =>
    pipe(
      value.split(","),
      Array.map((token) => token.trim()),
      Array.filter((token) => token.length > 0),
    ),
  ),
  Config.withDefault(Array.empty<string>()),
);

const matchesSelector = (name: string, selectors: readonly string[]) =>
  selectors.length === 0 ||
  Array.some(selectors, (selector) => name === selector || name.startsWith(`${selector}-`));

const numberedFixtureDirectoryPattern = /^\d{2}-.+$/;

export const readJsonFixture = Effect.fn("evals.corpus.readJson")(function* <A, I>(
  path: string,
  schema: Schema.Schema<A, I>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const contents = yield* fileSystem.readFileString(path);

  return yield* Schema.decodeUnknown(Schema.parseJson(schema), { errors: "all" })(contents);
});

export const readNumberedFixtures = Effect.fn("evals.corpus.readNumbered")(function* <A>(
  directory: string,
  readFixture: (path: string, name: string) => Effect.Effect<A, unknown, FileSystem.FileSystem>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const names = yield* fileSystem.readDirectory(directory);
  const selectors = yield* evalCorpusOnly;
  const fixtureNames = pipe(
    names,
    Array.filter((name) => /^\d{2}-.*\.json$/.test(name)),
    Array.filter((name) => matchesSelector(name, selectors)),
    Array.sort(Order.string),
  );
  if (fixtureNames.length === 0) {
    return yield* new EvalCorpusError({
      message:
        selectors.length === 0
          ? `No numbered JSON fixtures found in ${directory}`
          : `No fixtures in ${directory} match ${Array.join(selectors, ", ")}`,
    });
  }

  return yield* Effect.forEach(fixtureNames, (name) =>
    readFixture(path.join(directory, name), name).pipe(
      Effect.mapError((cause) => new EvalCorpusError({ message: `${name}: ${String(cause)}` })),
      Effect.map((value) => ({ name, value })),
    ),
  );
});

interface ReadNumberedFixtureDirectoriesOptions<A> {
  readonly directory: string;
  readonly readFixture: (
    path: string,
    name: string,
  ) => Effect.Effect<A, unknown, FileSystem.FileSystem | Path.Path>;
  readonly selectors: ReadonlyArray<string>;
}

const readNumberedFixtureDirectoriesWithSelectors = Effect.fn(
  "evals.corpus.readNumberedDirectoriesWithSelectors",
)(function* <A>({ directory, readFixture, selectors }: ReadNumberedFixtureDirectoriesOptions<A>) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const names = yield* fileSystem.readDirectory(directory);
  const candidates = pipe(
    names,
    Array.filter((name) => numberedFixtureDirectoryPattern.test(name)),
    Array.sort(Order.string),
  );
  const fixtureDirectories = pipe(
    yield* Effect.filter(candidates, (name) =>
      fileSystem
        .stat(path.join(directory, name))
        .pipe(Effect.map((info) => info.type === "Directory")),
    ),
    Array.map((name) => ({ directoryName: name, name: `${name}.json` })),
    Array.filter(({ name }) => matchesSelector(name, selectors)),
  );
  if (fixtureDirectories.length === 0) {
    return yield* new EvalCorpusError({
      message:
        selectors.length === 0
          ? `No numbered fixture directories found in ${directory}`
          : `No fixture directories in ${directory} match ${Array.join(selectors, ", ")}`,
    });
  }

  return yield* Effect.forEach(fixtureDirectories, ({ directoryName, name }) =>
    readFixture(path.join(directory, directoryName), name).pipe(
      Effect.mapError((cause) => new EvalCorpusError({ message: `${name}: ${String(cause)}` })),
      Effect.map((value) => ({ name, value })),
    ),
  );
});

export const readNumberedFixtureDirectories = Effect.fn("evals.corpus.readNumberedDirectories")(
  function* <A>(
    directory: string,
    readFixture: ReadNumberedFixtureDirectoriesOptions<A>["readFixture"],
  ) {
    const selectors = yield* evalCorpusOnly;

    return yield* readNumberedFixtureDirectoriesWithSelectors({
      directory,
      readFixture,
      selectors,
    });
  },
);

export const readAllNumberedFixtureDirectories = Effect.fn(
  "evals.corpus.readAllNumberedDirectories",
)(<A>(directory: string, readFixture: ReadNumberedFixtureDirectoriesOptions<A>["readFixture"]) =>
  readNumberedFixtureDirectoriesWithSelectors({
    directory,
    readFixture,
    selectors: Array.empty<string>(),
  }),
);
