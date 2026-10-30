import type {
  AssignRunOptions,
  CardTask,
  RescoredCardTask,
  StructuringCommand,
  StructuringCorpus,
} from "#evals/structuring/types";
import { CORPUS_IDS } from "@reintersect/chat-structuring/corpus";
import { Array, Either, Match, Option, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { ML_SCORER_DIRECTORY } from "#evals/structuring/assign/mlScorer";
import {
  BACKFILL_USAGE,
  BackfillFlagFields,
  backfillOptionsOf,
  hasBackfillFlags,
} from "#evals/structuring/backfill/args";
import { IRC_SPLITS } from "#evals/structuring/irc/manifest";
import { LANE_EVAL_USAGE, laneSuiteOf, parseLaneCommand } from "#evals/structuring/lanes/args";
import { PROMISE_EVAL_USAGE, parsePromiseCommand } from "#evals/structuring/promise/args";
import { parseReplayCommand, REPLAY_EVAL_USAGE } from "#evals/structuring/replay/args";

const STRUCTURING_CORE_USAGE =
  "structuring: validate |status run|settled run|cards run|relay run [--pipeline=rules|frontier] [--allow-paid] [--out=<dir>] | status rescore|settled rescore <run.json> | assign run [--corpus=fixtures|interleave|irc] [--split=train|dev|test] [--pipeline=frontier|cascade|both] [--offline] [--allow-paid] [--weights=<tune.json>] [--out=<dir>] [--scorer-dir=<dir>] [--parity] [--scripts=<id,id>] | assign tune-scorer [--corpus=fixtures|interleave|irc] [--split=train|dev|test] [--max-escalation=<0..1>] [--out=<file>] [--closed-loop [--train-files=<n>] [--sweeps=<n>]] | irc import [--splits=train,dev,test] [--force] | shadow-report [--since=YYYY-MM-DD] [--until=YYYY-MM-DD] [--team=<circle id>] [--org=<organization id>] [--out=<dir>]";

export const STRUCTURING_EVAL_USAGE = `${STRUCTURING_CORE_USAGE} | ${BACKFILL_USAGE} | ${PROMISE_EVAL_USAGE} | ${REPLAY_EVAL_USAGE} | ${LANE_EVAL_USAGE}`;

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
  scripts: Schema.optionalWith(Schema.String, { default: () => "" }),
  ...BackfillFlagFields,
});

const CompareFlagsSchema = Schema.Struct({
  a: Schema.NonEmptyTrimmedString,
  b: Schema.NonEmptyTrimmedString,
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

const CARD_TASKS = ["status", "settled", "cards", "relay"] as const;

const RESCORED_TASKS: ReadonlyArray<RescoredCardTask> = ["status", "settled"];

const RescoreFlagsSchema = Schema.Struct({});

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

    const scripts = Array.filter(flags.scripts.split(","), (id) => id !== "");
    const unknown = Array.filter(scripts, (id) => !Array.contains(CORPUS_IDS, id));

    if (Array.isNonEmptyReadonlyArray(scripts) && flags.corpus === "interleave") {
      return Either.left(argsError("--scripts applies to --corpus=fixtures or irc"));
    }
    if (flags.corpus === "fixtures" && Array.isNonEmptyReadonlyArray(unknown)) {
      return Either.left(argsError(`Unknown fixture scripts ${Array.join(unknown, ", ")}`));
    }

    const backfill = {
      streamWindow: flags["stream-window"],
      route: flags.route,
      dryRun: flags["dry-run"],
      concurrency: flags.concurrency,
    };

    return Either.flatMap(
      corpusOf(flags.corpus),
      (corpus): Either.Either<StructuringCommand, StructuringArgsError> => {
        const options: AssignRunOptions = {
          corpus,
          split: flags.split,
          pipeline: flags.pipeline,
          offline: flags.offline,
          allowPaid: flags["allow-paid"],
          weights: flags.weights,
          out: flags.out,
          scorerDirectory: flags["scorer-dir"],
          parity: flags.parity,
          scripts,
        };

        return Option.match(flags["backfill-batch"], {
          onNone: () =>
            hasBackfillFlags(backfill)
              ? Either.left(
                  argsError(
                    "--stream-window, --route, --dry-run and --concurrency need --backfill-batch",
                  ),
                )
              : Either.right<StructuringCommand>({ _tag: "assignRun", options }),
          onSome: (batch) =>
            Either.mapBoth(backfillOptionsOf({ batch, run: options, ...backfill }), {
              onLeft: argsError,
              onRight: (backfillOptions): StructuringCommand => ({
                _tag: "assignBackfill",
                options: backfillOptions,
              }),
            }),
        });
      },
    );
  });

const parseCompare = (tokens: ReadonlyArray<string>) =>
  Either.map(
    decodeFlags(CompareFlagsSchema, tokens),
    ({ a, b }): StructuringCommand => ({ _tag: "assignCompare", options: { a, b } }),
  );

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
          (): StructuringCommand => ({ _tag: "cardTaskRescore", options: { task, path } }),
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

const parseOwnArgs = (command: string, paths: ReadonlyArray<string>) =>
  Match.value(command).pipe(
    Match.when("promise", () =>
      Option.some<Either.Either<StructuringCommand, string>>(parsePromiseCommand(paths)),
    ),
    Match.when("replay", () =>
      Option.some<Either.Either<StructuringCommand, string>>(parseReplayCommand(paths)),
    ),
    Match.orElse(() =>
      Option.map(
        laneSuiteOf(command),
        (suite): Either.Either<StructuringCommand, string> => parseLaneCommand(suite, paths),
      ),
    ),
  );

const parseAssign = (subcommand: string, tokens: ReadonlyArray<string>) =>
  Match.value(subcommand).pipe(
    Match.when("run", () => parseRun(tokens)),
    Match.when("tune-scorer", () => parseTune(tokens)),
    Match.when("compare", () => parseCompare(tokens)),
    Match.option,
  );

export const parseStructuringCommand = (
  command: string,
  paths: ReadonlyArray<string>,
): Either.Either<StructuringCommand, StructuringArgsError> => {
  const [subcommand = "", ...tokens] = paths;
  const ownArgs = parseOwnArgs(command, paths);
  const assign = command === "assign" ? parseAssign(subcommand, tokens) : Option.none();

  if (command === "validate") {
    return Array.isNonEmptyReadonlyArray(paths)
      ? Either.left(argsError("validate takes no arguments"))
      : Either.right({ _tag: "validate" });
  }
  if (command === "shadow-report") return parseShadowReport(paths);
  if (Option.isSome(ownArgs)) return Either.mapLeft(ownArgs.value, argsError);
  if (Option.isSome(assign)) return assign.value;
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
  command === "replay" ||
  Option.isSome(laneSuiteOf(command)) ||
  Option.isSome(cardTaskOf(command));
