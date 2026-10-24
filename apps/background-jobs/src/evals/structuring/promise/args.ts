import type { PromiseCommand } from "#evals/structuring/promise/types";
import { Array, Either, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { PROMISE_DOORS, PROMISE_SETS } from "#evals/structuring/promise/types";

export const PROMISE_EVAL_USAGE =
  "promise dry-run | promise run --set=tuning|heldout [--door=cue|production] [--allow-paid] [--out=<dir>] | promise rescore --artifact=<run.json> [--min-confidence=<0..1>] | promise replay --inputs=<jsonl> --labels=<jsonl> --promises=<jsonl> [--allow-paid] [--out=<dir>] | promise check-replay --inputs=<jsonl> --labels=<jsonl> [--allow-paid] [--out=<dir>]";

const RunFlagsSchema = Schema.Struct({
  set: Schema.Literal(...PROMISE_SETS),
  door: Schema.optionalWith(Schema.Literal(...PROMISE_DOORS), { default: () => "cue" as const }),
  "allow-paid": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const RescoreFlagsSchema = Schema.Struct({
  artifact: Schema.NonEmptyTrimmedString,
  "min-confidence": Schema.optionalWith(Schema.NumberFromString.pipe(Schema.between(0, 1)), {
    as: "Option",
  }),
});

const ReplayFlagsSchema = Schema.Struct({
  inputs: Schema.NonEmptyTrimmedString,
  labels: Schema.NonEmptyTrimmedString,
  promises: Schema.NonEmptyTrimmedString,
  "allow-paid": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const CheckReplayFlagsSchema = Schema.Struct({
  inputs: Schema.NonEmptyTrimmedString,
  labels: Schema.NonEmptyTrimmedString,
  "allow-paid": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const decodeFlags = <A, I>(schema: Schema.Schema<A, I>, tokens: ReadonlyArray<string>) => {
  const { positionals, flags } = parseEvalFlags(tokens);

  if (Array.isNonEmptyReadonlyArray(positionals)) {
    return Either.left(`Unexpected argument ${Array.headNonEmpty(positionals)}`);
  }

  return Either.mapLeft(
    Schema.decodeUnknownEither(schema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(flags),
    ),
    (error) => `Invalid flags\n${ParseResult.TreeFormatter.formatErrorSync(error)}`,
  );
};

export const parsePromiseCommand = (
  paths: ReadonlyArray<string>,
): Either.Either<PromiseCommand, string> => {
  const [subcommand = "", ...tokens] = paths;

  if (subcommand === "dry-run") {
    return Array.isNonEmptyReadonlyArray(tokens)
      ? Either.left("promise dry-run takes no arguments")
      : Either.right({ _tag: "promiseDryRun" });
  }
  if (subcommand === "run") {
    return Either.map(
      decodeFlags(RunFlagsSchema, tokens),
      (flags): PromiseCommand => ({
        _tag: "promiseRun",
        options: {
          set: flags.set,
          door: flags.door,
          allowPaid: flags["allow-paid"],
          out: flags.out,
        },
      }),
    );
  }
  if (subcommand === "rescore") {
    return Either.map(
      decodeFlags(RescoreFlagsSchema, tokens),
      (flags): PromiseCommand => ({
        _tag: "promiseRescore",
        options: { artifact: flags.artifact, minConfidence: flags["min-confidence"] },
      }),
    );
  }
  if (subcommand === "replay") {
    return Either.map(
      decodeFlags(ReplayFlagsSchema, tokens),
      (flags): PromiseCommand => ({
        _tag: "promiseReplay",
        options: {
          inputs: flags.inputs,
          labels: flags.labels,
          promises: flags.promises,
          allowPaid: flags["allow-paid"],
          out: flags.out,
        },
      }),
    );
  }
  if (subcommand === "check-replay") {
    return Either.map(
      decodeFlags(CheckReplayFlagsSchema, tokens),
      (flags): PromiseCommand => ({
        _tag: "promiseCheckReplay",
        options: {
          inputs: flags.inputs,
          labels: flags.labels,
          allowPaid: flags["allow-paid"],
          out: flags.out,
        },
      }),
    );
  }

  return Either.left(`Unknown promise command "${Array.join(paths, " ")}"`);
};
