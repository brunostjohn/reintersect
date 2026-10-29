import type { StoryRouteProvider } from "#evals/stories/routes/types";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Array, Data, Either, Option, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import {
  catalogFlag,
  concurrencyFlag,
  decodeFlags,
  noPositionals,
  providerFlag,
  runsFlag,
  STORY_MAX_CONCURRENCY,
  seedsFlag,
  snapshotNameFlag,
} from "#evals/stories/commands/args";
import { STORY_OPENROUTER_BAKE_OFF_MODELS } from "#evals/stories/models";
import { StoryRouteChoice } from "#evals/stories/routes/types";

const ROUTE_USAGE =
  "[--provider=AnthropicClaudeCode|OpenAICodex|OpenRouter] [--cap=<usd> --allow-paid, OpenRouter only] [--catalog=<file>]";

const RUN_USAGE = `[--seeds=1,2,3] [--runs=<1..10>] [--model=<candidate>] [--concurrency=1..${STORY_MAX_CONCURRENCY}] ${ROUTE_USAGE}`;

const CALIBRATE_USAGE = `[--concurrency=1..${STORY_MAX_CONCURRENCY}] ${ROUTE_USAGE}`;

export const THEMES_SUITE_USAGE = `themes run ${RUN_USAGE}`;

export const WRITE_SUITE_USAGE = `write run ${RUN_USAGE} | write calibrate ${CALIBRATE_USAGE}`;

export const LONGITUDINAL_SUITE_USAGE = `longitudinal run ${RUN_USAGE}`;

export const INTERACTIVE_SUITE_USAGE = `interactive run ${RUN_USAGE} | interactive calibrate ${CALIBRATE_USAGE}`;

export const LEAKS_SUITE_USAGE = `leaks run ${RUN_USAGE}`;

export const SNAPSHOT_SUITE_USAGE = `snapshot label --name=<snapshot> ${CALIBRATE_USAGE} | snapshot run --name=<snapshot> ${ROUTE_USAGE} (both inside pnpm stack exec)`;

export const CAP_REQUIRED_MESSAGE =
  "--provider=OpenRouter needs --cap=<usd>, the most the estimate may reach before this run refuses";

export const OPENROUTER_ONLY_FLAGS_MESSAGE =
  "--cap and --allow-paid only apply to --provider=OpenRouter; the default subscription route costs nothing";

const allowPaidFlag = Schema.optionalWith(Schema.BooleanFromString, { default: () => false });

const routeFields = {
  provider: providerFlag,
  cap: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.positive(), Schema.finite()), {
    as: "Option",
  }),
  "allow-paid": allowPaidFlag,
  catalog: catalogFlag,
};

export const StoryRouteFlagsSchema = Schema.Struct(routeFields);

const RunFlagsSchema = Schema.Struct({
  seeds: seedsFlag,
  runs: runsFlag,
  model: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  concurrency: concurrencyFlag,
  ...routeFields,
});

const CalibrateFlagsSchema = Schema.Struct({ concurrency: concurrencyFlag, ...routeFields });

const SnapshotLabelFlagsSchema = Schema.Struct({
  name: snapshotNameFlag,
  concurrency: concurrencyFlag,
  ...routeFields,
});

const SnapshotRunFlagsSchema = Schema.Struct({ name: snapshotNameFlag, ...routeFields });

interface RouteFlags {
  readonly provider: Option.Option<StoryRouteProvider>;
  readonly cap: Option.Option<number>;
  readonly "allow-paid": boolean;
}

export const parseRouteChoice = (flags: RouteFlags): Either.Either<StoryRouteChoice, string> => {
  if (Option.contains(flags.provider, "OpenRouter")) {
    return Either.map(
      Either.fromOption(flags.cap, () => CAP_REQUIRED_MESSAGE),
      (capUsd) => StoryRouteChoice.OpenRouter({ capUsd, allowPaid: flags["allow-paid"] }),
    );
  }
  if (Option.isSome(flags.cap) || flags["allow-paid"]) {
    return Either.left(OPENROUTER_ONLY_FLAGS_MESSAGE);
  }

  return Either.right(
    StoryRouteChoice.Subscription({
      provider: Option.flatMap(flags.provider, Schema.decodeUnknownOption(ModelProviderSchema)),
    }),
  );
};

const outsideOpenRouterBakeOff = (model: Option.Option<string>) =>
  Option.exists(
    model,
    (id) => !Array.some(STORY_OPENROUTER_BAKE_OFF_MODELS, (listed) => listed === id),
  );

const openRouterCandidate = (route: StoryRouteChoice, model: Option.Option<string>) =>
  route._tag === "OpenRouter" && outsideOpenRouterBakeOff(model)
    ? Either.left(
        `--provider=OpenRouter takes --model from the OpenRouter bake-off only: ${Array.join(STORY_OPENROUTER_BAKE_OFF_MODELS, ", ")}`,
      )
    : Either.right(model);

export interface StoriesRouteOptions {
  readonly route: StoryRouteChoice;
  readonly catalogPath: Option.Option<string>;
}

export interface StoriesCalibrateOptions extends StoriesRouteOptions {
  readonly concurrency: number;
}

export interface StoriesSnapshotOptions extends StoriesRouteOptions {
  readonly name: string;
}

export interface StoriesSnapshotLabelOptions extends StoriesSnapshotOptions {
  readonly concurrency: number;
}

export interface StoriesSuiteRunOptions extends StoriesCalibrateOptions {
  readonly seeds: Array.NonEmptyReadonlyArray<number>;
  readonly runs: number;
  readonly model: Option.Option<string>;
}

export type StoriesSuiteCommand = Data.TaggedEnum<{
  ThemesRun: StoriesSuiteRunOptions;
  WriteRun: StoriesSuiteRunOptions;
  WriteCalibrate: StoriesCalibrateOptions;
  LongitudinalRun: StoriesSuiteRunOptions;
  InteractiveRun: StoriesSuiteRunOptions;
  InteractiveCalibrate: StoriesCalibrateOptions;
  LeaksRun: StoriesSuiteRunOptions;
  SnapshotLabel: StoriesSnapshotLabelOptions;
  SnapshotRun: StoriesSnapshotOptions;
}>;

export const StoriesSuiteCommand = Data.taggedEnum<StoriesSuiteCommand>();

export type StoriesSuiteParse = Option.Option<Either.Either<StoriesSuiteCommand, string>>;

const runOptions = (flags: ReadonlyMap<string, string>) =>
  Either.flatMap(decodeFlags(RunFlagsSchema, flags), (decoded) =>
    Either.flatMap(parseRouteChoice(decoded), (route) =>
      Either.map(
        openRouterCandidate(route, decoded.model),
        (model): StoriesSuiteRunOptions => ({
          seeds: decoded.seeds,
          runs: decoded.runs,
          model,
          route,
          concurrency: decoded.concurrency,
          catalogPath: decoded.catalog,
        }),
      ),
    ),
  );

const calibrateOptions = (flags: ReadonlyMap<string, string>) =>
  Either.flatMap(decodeFlags(CalibrateFlagsSchema, flags), (decoded) =>
    Either.map(
      parseRouteChoice(decoded),
      (route): StoriesCalibrateOptions => ({
        route,
        concurrency: decoded.concurrency,
        catalogPath: decoded.catalog,
      }),
    ),
  );

const snapshotLabelOptions = (flags: ReadonlyMap<string, string>) =>
  Either.flatMap(decodeFlags(SnapshotLabelFlagsSchema, flags), (decoded) =>
    Either.map(
      parseRouteChoice(decoded),
      (route): StoriesSnapshotLabelOptions => ({
        name: decoded.name,
        route,
        concurrency: decoded.concurrency,
        catalogPath: decoded.catalog,
      }),
    ),
  );

const snapshotRunOptions = (flags: ReadonlyMap<string, string>) =>
  Either.flatMap(decodeFlags(SnapshotRunFlagsSchema, flags), (decoded) =>
    Either.map(
      parseRouteChoice(decoded),
      (route): StoriesSnapshotOptions => ({
        name: decoded.name,
        route,
        catalogPath: decoded.catalog,
      }),
    ),
  );

interface RunOnlyParserOptions {
  readonly command: string;
  readonly build: (options: StoriesSuiteRunOptions) => StoriesSuiteCommand;
}

const runOnlyParser =
  ({ command, build }: RunOnlyParserOptions) =>
  (paths: ReadonlyArray<string>): StoriesSuiteParse => {
    const { positionals, flags } = parseEvalFlags(paths);
    const [first, ...rest] = positionals;

    if (first !== "run") return Option.none();

    return Option.some(
      Either.andThen(noPositionals(rest, `${command} run`), Either.map(runOptions(flags), build)),
    );
  };

export const parseThemesSuite = runOnlyParser({
  command: "themes",
  build: StoriesSuiteCommand.ThemesRun,
});

export const parseLongitudinalSuite = runOnlyParser({
  command: "longitudinal",
  build: StoriesSuiteCommand.LongitudinalRun,
});

export const parseLeaksSuite = runOnlyParser({
  command: "leaks",
  build: StoriesSuiteCommand.LeaksRun,
});

export const parseInteractiveSuite = (paths: ReadonlyArray<string>): StoriesSuiteParse => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [first, ...rest] = positionals;

  if (first === "calibrate") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, "interactive calibrate"),
        Either.map(calibrateOptions(flags), StoriesSuiteCommand.InteractiveCalibrate),
      ),
    );
  }

  return runOnlyParser({ command: "interactive", build: StoriesSuiteCommand.InteractiveRun })(
    paths,
  );
};

export const parseSnapshotSuite = (paths: ReadonlyArray<string>): StoriesSuiteParse => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [first, ...rest] = positionals;

  if (first === "label") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, "snapshot label"),
        Either.map(snapshotLabelOptions(flags), StoriesSuiteCommand.SnapshotLabel),
      ),
    );
  }
  if (first === "run") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, "snapshot run"),
        Either.map(snapshotRunOptions(flags), StoriesSuiteCommand.SnapshotRun),
      ),
    );
  }

  return Option.none();
};

export const parseWriteSuite = (paths: ReadonlyArray<string>): StoriesSuiteParse => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [first, ...rest] = positionals;

  if (first === "run") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, "write run"),
        Either.map(runOptions(flags), StoriesSuiteCommand.WriteRun),
      ),
    );
  }
  if (first === "calibrate") {
    return Option.some(
      Either.andThen(
        noPositionals(rest, "write calibrate"),
        Either.map(calibrateOptions(flags), StoriesSuiteCommand.WriteCalibrate),
      ),
    );
  }

  return Option.none();
};
