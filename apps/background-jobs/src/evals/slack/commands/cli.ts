import { TypeSafe } from "@reintersect/effect/services";
import { Console, Effect, Either, Option, pipe, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { parseGroupingCommand, SLACK_GROUPING_USAGE } from "#evals/slack/grouping/args";
import { compareGroupingArtifacts } from "#evals/slack/grouping/compare";
import { OfflineGroupingLayer } from "#evals/slack/grouping/offline";
import { runGroupingEval } from "#evals/slack/grouping/run";
import { scoreSlackTitleRunFile, validateSlackTitleCorpus } from "#evals/slack/titleCorpus";
import { runSlackTitleEval } from "#evals/slack/titleRun";

export const SLACK_EVAL_USAGE = `slack: ${SLACK_GROUPING_USAGE} | titles-validate <directory> | titles-score <run.json> <directory> | titles-run <directory> [--runs=<1..20>] [--model=<id>] [--out=<run.json>]`;

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const parseRunCount = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 20)),
);

const groupingWithoutModel = (paths: readonly string[]) =>
  Either.match(parseGroupingCommand(paths), {
    onLeft: (error) => Option.some(Effect.fail(error)),
    onRight: (parsed) => {
      if (parsed._tag === "compare") {
        return Option.some(
          compareGroupingArtifacts(parsed.options).pipe(Effect.flatMap(Console.log)),
        );
      }
      if (!parsed.options.offline) return Option.none();

      return Option.some(
        runGroupingEval(parsed.options).pipe(Effect.provide(OfflineGroupingLayer)),
      );
    },
  });

const groupingWithModel = (paths: readonly string[]) =>
  pipe(
    Either.getRight(parseGroupingCommand(paths)),
    Option.flatMap((parsed) =>
      parsed._tag === "run" ? Option.some(parsed.options) : Option.none(),
    ),
    Option.filter((options) => !options.offline),
    Option.map((options) => runGroupingEval(options).pipe(Effect.provide(TypeSafe.Default))),
  );

export const slackCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [first, second] = parseEvalFlags(paths).positionals;

  if (command === "grouping") return groupingWithoutModel(paths);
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

  if (command === "grouping") return groupingWithModel(paths);
  if (command !== "titles-run" || directory === undefined) return Option.none();

  const out = Option.fromNullable(flags.get("out"));
  const model = Option.fromNullable(flags.get("model"));

  return Option.map(parseRunCount(flags.get("runs") ?? "1"), (runs) =>
    runSlackTitleEval({ directory, runs, model, out }).pipe(Effect.flatMap(printJson)),
  );
};
