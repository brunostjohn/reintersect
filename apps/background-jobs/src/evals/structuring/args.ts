import type {
  CardTask,
  RescoredCardTask,
  StructuringCommand,
  StructuringCorpus,
} from "#evals/structuring/types";
import { Array, Either, Option, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { ML_SCORER_DIRECTORY } from "#evals/structuring/assign/mlScorer";
import { IRC_SPLITS } from "#evals/structuring/irc/manifest";
import { PROMISE_EVAL_USAGE, parsePromiseCommand } from "#evals/structuring/promise/args";

const STRUCTURING_CORE_USAGE =
  "structuring: validate |status run|settled run|cards run [--pipeline=rules|frontier] [--allow-paid] [--out=<dir>] | status rescore|settled rescore <run.json> [--agreed-min=<0..1>] [--proposal-min=<0..1>] [--pushback-max=<0..1>] | assign run [--corpus=fixtures|interleave|irc] [--split=train|dev|test] [--pipeline=frontier|cascade|both] [--offline] [--allow-paid] [--weights=<tune.json>] [--out=<dir>] [--scorer-dir=<dir>] [--parity] | assign tune-scorer [--corpus=fixtures|interleave|irc] [--split=train|dev|test] [--max-escalation=<0..1>] [--out=<file>] [--closed-loop [--train-files=<n>] [--sweeps=<n>]] | irc import [--splits=train,dev,test] [--force] | shadow-report [--since=YYYY-MM-DD] [--until=YYYY-MM-DD] [--team=<circle id>] [--org=<organization id>] [--out=<dir>]";

export const STRUCTURING_EVAL_USAGE = `${STRUCTURING_CORE_USAGE} | ${PROMISE_EVAL_USAGE}`;

export class StructuringArgsError extends Schema.TaggedError<StructuringArgsError>()(
  "StructuringArgsError",
  { message: Schema.String },
) {}

const argsError = (message: string) =>
  new StructuringArgsError({ message: `${message}. Usage: ${STRUCTURING_EVAL_USAGE}` });

const SplitSchema = Schema.Literal(...IRC_SPLITS);

const CorpusFlagsSchema = {
  corpus: Schema.optionalWith(Schema.String, { default: () => "fixtures" }),
  split: Schema.optionalWith(SplitSchema, { default: () => "test" as const }),
};

const RunFlagsSchema = Schema.Struct({
  ...CorpusFlagsSchema,
  parity: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  "scorer-dir": Schema.optionalWith(Schema.NonEmptyTrimmedString, {
    default: () => ML_SCORER_DIRECTORY,
  }),
  pipeline: Schema.optionalWith(Schema.Literal("frontier", "cascade", "both"), {
    default: () => "cascade" as const,
  }),
  offline: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  "allow-paid": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  weights: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const TuneFlagsSchema = Schema.Struct({
  ...CorpusFlagsSchema,
  "closed-loop": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  "train-files": Schema.optionalWith(
    Schema.NumberFromString.pipe(Schema.int(), Schema.between(0, 153)),
    { default: () => 8 },
  ),
  sweeps: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 5)), {
    default: () => 2,
  }),
  "max-escalation": Schema.optionalWith(Schema.NumberFromString.pipe(Schema.between(0, 1)), {
    default: () => 0.4,
  }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const CardTaskFlagsSchema = Schema.Struct({
  pipeline: Schema.optionalWith(Schema.Literal("rules", "frontier"), { default: () => "rules" }),
  "allow-paid": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const CARD_TASKS = ["status", "settled", "cards"] as const;

const RESCORED_TASKS: ReadonlyArray<RescoredCardTask> = ["status", "settled"];

const Threshold = Schema.NumberFromString.pipe(Schema.between(0, 1));

const RescoreFlagsSchema = Schema.Struct({
  "agreed-min": Schema.optionalWith(Threshold, { as: "Option" }),
  "proposal-min": Schema.optionalWith(Threshold, { as: "Option" }),
  "pushback-max": Schema.optionalWith(Threshold, { as: "Option" }),
});

const ImportFlagsSchema = Schema.Struct({
  splits: Schema.optionalWith(Schema.String, { default: () => "train,dev,test" }),
  force: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
});

const utcDayStart = (day: string) => Date.parse(`${day}T00:00:00.000Z`);

const CalendarDateSchema = Schema.String.pipe(
  Schema.pattern(/^\d{4}-\d{2}-\d{2}$/u),
  Schema.filter(
    (day) =>
      !Number.isNaN(utcDayStart(day)) &&
      new Date(utcDayStart(day)).toISOString().slice(0, 10) === day,
    { message: () => "Expected a calendar date as YYYY-MM-DD" },
  ),
);

const ShadowReportFlagsSchema = Schema.Struct({
  since: Schema.optionalWith(CalendarDateSchema, { as: "Option" }),
  until: Schema.optionalWith(CalendarDateSchema, { as: "Option" }),
  team: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  org: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const decodeFlags = <A, I>(schema: Schema.Schema<A, I>, tokens: ReadonlyArray<string>) => {
  const { positionals, flags } = parseEvalFlags(tokens);

  if (Array.isNonEmptyReadonlyArray(positionals)) {
    return Either.left(argsError(`Unexpected argument ${Array.headNonEmpty(positionals)}`));
  }

  return Either.mapLeft(
    Schema.decodeUnknownEither(schema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(flags),
    ),
    (error) => argsError(`Invalid flags\n${ParseResult.TreeFormatter.formatErrorSync(error)}`),
  );
};

const corpusOf = (corpus: string): Either.Either<StructuringCorpus, StructuringArgsError> => {
  if (corpus === "fixtures" || corpus === "interleave" || corpus === "irc") {
    return Either.right(corpus);
  }
  if (corpus === "golden") {
    return Either.left(
      argsError("The golden corpus is not built yet; use --corpus=fixtures, interleave or irc"),
    );
  }

  return Either.left(argsError(`Unknown corpus ${corpus}`));
};

const parseRun = (tokens: ReadonlyArray<string>) =>
  Either.flatMap(decodeFlags(RunFlagsSchema, tokens), (flags) => {
    if (flags.pipeline === "frontier" && flags.offline) {
      return Either.left(
        argsError(
          "--offline only applies to the cascade; the frontier pipeline always calls its model",
        ),
      );
    }

    return Either.map(
      corpusOf(flags.corpus),
      (corpus): StructuringCommand => ({
        _tag: "assignRun",
        options: {
          corpus,
          split: flags.split,
          pipeline: flags.pipeline,
          offline: flags.offline,
          allowPaid: flags["allow-paid"],
          weights: flags.weights,
          out: flags.out,
          scorerDirectory: flags["scorer-dir"],
          parity: flags.parity,
        },
      }),
    );
  });

const parseTune = (tokens: ReadonlyArray<string>) =>
  Either.flatMap(decodeFlags(TuneFlagsSchema, tokens), (flags) =>
    Either.map(
      corpusOf(flags.corpus),
      (corpus): StructuringCommand => ({
        _tag: "tuneScorer",
        options: {
          corpus,
          split: flags.split,
          maxEscalation: flags["max-escalation"],
          out: flags.out,
          closedLoop: flags["closed-loop"],
          trainFiles: flags["train-files"],
          sweeps: flags.sweeps,
        },
      }),
    ),
  );

const parseImport = (tokens: ReadonlyArray<string>) =>
  Either.flatMap(decodeFlags(ImportFlagsSchema, tokens), (flags) => {
    const requested = Array.filter(flags.splits.split(","), (split) => split !== "");
    const splits = Array.filter(IRC_SPLITS, (split) => Array.contains(requested, split));
    const unknown = Array.filter(requested, (split) => !Array.contains<string>(IRC_SPLITS, split));

    if (Array.isNonEmptyReadonlyArray(unknown) || !Array.isNonEmptyReadonlyArray(splits)) {
      return Either.left(argsError(`--splits takes train, dev and/or test, got ${flags.splits}`));
    }

    return Either.right<StructuringCommand>({
      _tag: "ircImport",
      options: { splits, force: flags.force },
    });
  });

const parseCardTask = (task: CardTask, tokens: ReadonlyArray<string>) =>
  Either.map(
    decodeFlags(CardTaskFlagsSchema, tokens),
    (flags): StructuringCommand => ({
      _tag: "cardTaskRun",
      options: { task, pipeline: flags.pipeline, allowPaid: flags["allow-paid"], out: flags.out },
    }),
  );

const parseRescore = (task: RescoredCardTask, tokens: ReadonlyArray<string>) => {
  const { positionals } = parseEvalFlags(tokens);

  return Option.match(
    Option.filter(Array.head(positionals), () => positionals.length === 1),
    {
      onNone: () => Either.left(argsError(`${task} rescore takes exactly one run.json path`)),
      onSome: (path) =>
        Either.map(
          decodeFlags(
            RescoreFlagsSchema,
            Array.filter(tokens, (token) => token.startsWith("--")),
          ),
          (flags): StructuringCommand => ({
            _tag: "cardTaskRescore",
            options: {
              task,
              path,
              thresholds: {
                agreedMin: flags["agreed-min"],
                proposalMin: flags["proposal-min"],
                pushbackMax: flags["pushback-max"],
              },
            },
          }),
        ),
    },
  );
};

const parseShadowReport = (tokens: ReadonlyArray<string>) =>
  Either.map(
    decodeFlags(ShadowReportFlagsSchema, tokens),
    (flags): StructuringCommand => ({
      _tag: "shadowReport",
      options: {
        since: flags.since,
        until: flags.until,
        teamId: flags.team,
        organizationId: flags.org,
        out: flags.out,
      },
    }),
  );

const cardTaskOf = (command: string) => Array.findFirst(CARD_TASKS, (task) => task === command);

export const parseStructuringCommand = (
  command: string,
  paths: ReadonlyArray<string>,
): Either.Either<StructuringCommand, StructuringArgsError> => {
  const [subcommand = "", ...tokens] = paths;

  if (command === "validate") {
    return Array.isNonEmptyReadonlyArray(paths)
      ? Either.left(argsError("validate takes no arguments"))
      : Either.right({ _tag: "validate" });
  }
  if (command === "shadow-report") return parseShadowReport(paths);
  if (command === "promise") return Either.mapLeft(parsePromiseCommand(paths), argsError);
  if (command === "assign" && subcommand === "run") return parseRun(tokens);
  if (command === "assign" && subcommand === "tune-scorer") return parseTune(tokens);
  if (command === "irc" && subcommand === "import") return parseImport(tokens);
  const cardTask = cardTaskOf(command);
  const rescoredTask = Array.findFirst(RESCORED_TASKS, (task) => task === command);

  if (subcommand === "run" && Option.isSome(cardTask)) return parseCardTask(cardTask.value, tokens);
  if (subcommand === "rescore" && Option.isSome(rescoredTask)) {
    return parseRescore(rescoredTask.value, tokens);
  }

  return Either.left(
    argsError(`Unknown structuring command "${Array.join([command, ...paths], " ")}"`),
  );
};

export const isStructuringCommand = (command: string) =>
  command === "validate" ||
  command === "assign" ||
  command === "irc" ||
  command === "shadow-report" ||
  command === "promise" ||
  Option.isSome(cardTaskOf(command));
