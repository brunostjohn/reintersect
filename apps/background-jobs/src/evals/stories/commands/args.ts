import type { StoryRouteProvider } from "#evals/stories/routes/types";
import type { StorySuite } from "#evals/stories/types";
import { Array, Data, Either, Option, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { STORIES_DEFAULT_SEEDS } from "#evals/stories/corpus/generator";
import { STORY_ROUTE_PROVIDERS } from "#evals/stories/routes/types";
import { STORY_SUITES } from "#evals/stories/types";

export const STORIES_FREE_USAGE =
  "validate [--seeds=1,2,3] | estimate <themes|write|longitudinal|leaks|interactive> [--seeds=1,2,3] [--runs=<1..10>] [--provider=AnthropicClaudeCode|OpenAICodex|OpenRouter] [--concurrency=1..4] [--catalog=<file>] | leaks lens [--seeds=1,2,3] | themes dry-run [--seeds=1,2,3] | write dry-run [--seeds=1,2,3] | longitudinal dry-run [--seeds=1,2,3] | interactive dry-run [--seeds=1,2,3] | snapshot plant --name=<snapshot> (inside pnpm stack exec) | compare <artifact.json> [<artifact.json>...]";

export const DRY_RUN_SUITES = ["themes", "write", "longitudinal", "interactive"] as const;

export type DryRunSuite = (typeof DRY_RUN_SUITES)[number];

export const STORY_DEFAULT_CONCURRENCY = 2;

export const STORY_MAX_CONCURRENCY = 4;

export type StoriesCommand = Data.TaggedEnum<{
  Validate: { readonly seeds: Array.NonEmptyReadonlyArray<number> };
  Estimate: {
    readonly suite: StorySuite;
    readonly seeds: Array.NonEmptyReadonlyArray<number>;
    readonly runs: number;
    readonly provider: Option.Option<StoryRouteProvider>;
    readonly concurrency: number;
    readonly catalogPath: Option.Option<string>;
  };
  LeaksLens: { readonly seeds: Array.NonEmptyReadonlyArray<number> };
  DryRun: { readonly suite: DryRunSuite; readonly seeds: Array.NonEmptyReadonlyArray<number> };
  SnapshotPlant: { readonly name: string };
  Compare: { readonly paths: Array.NonEmptyReadonlyArray<string> };
}>;

export const StoriesCommand = Data.taggedEnum<StoriesCommand>();

const SeedsSchema = Schema.compose(
  Schema.split(","),
  Schema.NonEmptyArray(Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 10_000))),
);

export const seedsFlag = Schema.optionalWith(SeedsSchema, { default: () => STORIES_DEFAULT_SEEDS });

export const catalogFlag = Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" });

export const snapshotNameFlag = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9][\w.-]{0,127}$/));

export const runsFlag = Schema.optionalWith(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 10)),
  { default: () => 1 },
);

export const concurrencyFlag = Schema.optionalWith(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, STORY_MAX_CONCURRENCY)),
  { default: () => STORY_DEFAULT_CONCURRENCY },
);

export const providerFlag = Schema.optionalWith(Schema.Literal(...STORY_ROUTE_PROVIDERS), {
  as: "Option",
});

const SeedFlagsSchema = Schema.Struct({ seeds: seedsFlag });

const SnapshotPlantFlagsSchema = Schema.Struct({ name: snapshotNameFlag });

const EstimateFlagsSchema = Schema.Struct({
  seeds: seedsFlag,
  catalog: catalogFlag,
  runs: runsFlag,
  provider: providerFlag,
  concurrency: concurrencyFlag,
});

export const decodeFlags = <A, I>(
  schema: Schema.Schema<A, I>,
  flags: ReadonlyMap<string, string>,
) =>
  Either.mapLeft(
    Schema.decodeUnknownEither(schema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(flags),
    ),
    (error) => `Invalid flags\n${ParseResult.TreeFormatter.formatErrorSync(error)}`,
  );

export const noPositionals = (positionals: ReadonlyArray<string>, command: string) =>
  Either.liftPredicate(
    positionals,
    (values) => values.length === 0,
    (values) => `stories ${command} takes no argument ${Array.join(values, " ")}`,
  );

const suiteOf = (value: string | undefined) =>
  Either.fromOption(
    Array.findFirst(STORY_SUITES, (suite) => suite === value),
    () => `stories estimate needs a suite: ${Array.join(STORY_SUITES, ", ")}`,
  );

export const parseStoriesCommand = (
  command: string,
  paths: ReadonlyArray<string>,
): Option.Option<Either.Either<StoriesCommand, string>> => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [first, ...rest] = positionals;

  if (command === "validate") {
    return Option.some(
      Either.andThen(
        noPositionals(positionals, command),
        Either.map(decodeFlags(SeedFlagsSchema, flags), (decoded) =>
          StoriesCommand.Validate({ seeds: decoded.seeds }),
        ),
      ),
    );
  }
  if (command === "estimate") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, command),
        Either.zipWith(suiteOf(first), decodeFlags(EstimateFlagsSchema, flags), (suite, decoded) =>
          StoriesCommand.Estimate({
            suite,
            seeds: decoded.seeds,
            runs: decoded.runs,
            provider: decoded.provider,
            concurrency: decoded.concurrency,
            catalogPath: decoded.catalog,
          }),
        ),
      ),
    );
  }
  const dryRunSuite = Array.findFirst(DRY_RUN_SUITES, (suite) => suite === command);

  if (Option.isSome(dryRunSuite) && first === "dry-run") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, `${command} dry-run`),
        Either.map(decodeFlags(SeedFlagsSchema, flags), (decoded) =>
          StoriesCommand.DryRun({ suite: dryRunSuite.value, seeds: decoded.seeds }),
        ),
      ),
    );
  }
  if (command === "snapshot" && first === "plant") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, "snapshot plant"),
        Either.map(decodeFlags(SnapshotPlantFlagsSchema, flags), (decoded) =>
          StoriesCommand.SnapshotPlant({ name: decoded.name }),
        ),
      ),
    );
  }
  if (command === "compare") {
    return Option.some(
      Either.andThen(
        Either.fromOption(
          Option.liftPredicate(positionals, Array.isNonEmptyReadonlyArray),
          () => "stories compare needs one or more artifact paths",
        ),
        (artifacts) =>
          Either.map(decodeFlags(Schema.Struct({}), flags), () =>
            StoriesCommand.Compare({ paths: artifacts }),
          ),
      ),
    );
  }
  if (command === "leaks" && first === "lens") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, "leaks lens"),
        Either.map(decodeFlags(SeedFlagsSchema, flags), (decoded) =>
          StoriesCommand.LeaksLens({ seeds: decoded.seeds }),
        ),
      ),
    );
  }

  return Option.none();
};
