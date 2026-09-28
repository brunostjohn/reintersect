import { Console, Effect, Option, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { scoreSlackRunFile, validateSlackCorpus } from "#evals/slack/corpus";
import { runSlackProposalEval } from "#evals/slack/run";
import { scoreSlackTitleRunFile, validateSlackTitleCorpus } from "#evals/slack/titleCorpus";
import { runSlackTitleEval } from "#evals/slack/titleRun";

export const SLACK_EVAL_USAGE =
  "slack: validate <directory> | score <run.json> <directory> | run <directory> [--runs=<1..20>] [--out=<run.json>] | titles-validate <directory> | titles-score <run.json> <directory> | titles-run <directory> [--runs=<1..20>] [--out=<run.json>]";

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const parseRunCount = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 20)),
);

export const slackCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [first, second] = parseEvalFlags(paths).positionals;

  if (command === "validate" && first !== undefined) {
    return Option.some(validateSlackCorpus(first).pipe(Effect.flatMap(printJson)));
  }
  if (command === "score" && first !== undefined && second !== undefined) {
    return Option.some(
      scoreSlackRunFile({ runPath: first, directory: second }).pipe(Effect.flatMap(printJson)),
    );
  }
  if (command === "titles-validate" && first !== undefined) {
    return Option.some(validateSlackTitleCorpus(first).pipe(Effect.flatMap(printJson)));
  }
  if (command === "titles-score" && first !== undefined && second !== undefined) {
    return Option.some(
      scoreSlackTitleRunFile({ runPath: first, directory: second }).pipe(Effect.flatMap(printJson)),
    );
  }

  return Option.none();
};

export const slackCommandWithModel = (command: string, paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [directory] = positionals;

  if ((command !== "run" && command !== "titles-run") || directory === undefined) {
    return Option.none();
  }

  const out = Option.fromNullable(flags.get("out"));

  return Option.map(parseRunCount(flags.get("runs") ?? "1"), (runs) =>
    command === "run"
      ? runSlackProposalEval({ directory, runs, out }).pipe(Effect.flatMap(printJson))
      : runSlackTitleEval({ directory, runs, out }).pipe(Effect.flatMap(printJson)),
  );
};
