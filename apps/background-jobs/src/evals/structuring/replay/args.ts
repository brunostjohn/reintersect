import type { ReplayCommand } from "#evals/structuring/replay/types";
import { Array, Either, Option, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";
import { REPLAY_TASKS } from "#evals/structuring/replay/types";

const REPLAY_CONCURRENCY_MAX = 16;

export const REPLAY_EVAL_USAGE =
  "replay settled|status --inputs=<jsonl> --labels=<jsonl> [--allow-paid] [--out=<dir>] [--concurrency=<1..16>] [--answers=<rows.jsonl>]";

const ReplayFlagsSchema = Schema.Struct({
  inputs: Schema.NonEmptyTrimmedString,
  labels: Schema.NonEmptyTrimmedString,
  "allow-paid": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  answers: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  concurrency: Schema.optionalWith(
    Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, REPLAY_CONCURRENCY_MAX)),
    { default: () => FRONTIER_CONCURRENCY },
  ),
});

export const parseReplayCommand = (
  paths: ReadonlyArray<string>,
): Either.Either<ReplayCommand, string> => {
  const [subcommand = "", ...tokens] = paths;
  const task = Array.findFirst(REPLAY_TASKS, (name) => name === subcommand);
  const { positionals, flags } = parseEvalFlags(tokens);

  if (Option.isNone(task))
    return Either.left(`replay takes settled or status, got "${subcommand}"`);
  if (Array.isNonEmptyReadonlyArray(positionals)) {
    return Either.left(`Unexpected argument ${Array.headNonEmpty(positionals)}`);
  }

  return Either.match(
    Schema.decodeUnknownEither(ReplayFlagsSchema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(flags),
    ),
    {
      onLeft: (error) =>
        Either.left(`Invalid flags\n${ParseResult.TreeFormatter.formatErrorSync(error)}`),
      onRight: (decoded) =>
        Either.right<ReplayCommand>({
          _tag: "cardReplay",
          options: {
            task: task.value,
            inputs: decoded.inputs,
            labels: decoded.labels,
            allowPaid: decoded["allow-paid"],
            out: decoded.out,
            concurrency: decoded.concurrency,
            answers: decoded.answers,
          },
        }),
    },
  );
};
