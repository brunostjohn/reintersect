import type { VoiceEvalCommand } from "./types.ts";
import { Array, Either, Option, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { DEFAULT_VOICE_MEMO_MODEL } from "#voiceMemos/constants";

export const MEMO_SUMMARY_COMMAND = "memo-summary";

export const MEMO_SUMMARY_EVAL_USAGE =
  "voice: memo-summary validate <directory> | memo-summary run <directory> [--runs=<1..5>] [--model=<id>] [--out=<report.json>] [--judge] [--allow-paid] | memo-summary rescore <report.json> [--out=<report.json>]";

const OutFlag = Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" });

const RunFlagsSchema = Schema.Struct({
  runs: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 5)), {
    default: () => 1,
  }),
  model: Schema.optionalWith(Schema.String.pipe(Schema.pattern(/^[\w.-]+\/[\w.:-]+$/)), {
    default: () => DEFAULT_VOICE_MEMO_MODEL,
  }),
  out: OutFlag,
  judge: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  "allow-paid": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
});

const RescoreFlagsSchema = Schema.Struct({ out: OutFlag });

const singlePositional = (positionals: ReadonlyArray<string>, what: string) =>
  Either.fromOption(
    Option.filter(Array.head(positionals), () => positionals.length === 1),
    () => `memo-summary takes exactly one ${what}`,
  );

const decodeFlags = <A, I>(schema: Schema.Schema<A, I>, flags: ReadonlyMap<string, string>) =>
  Either.mapLeft(
    Schema.decodeUnknownEither(schema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(flags),
    ),
    (error) => `Invalid flags\n${ParseResult.TreeFormatter.formatErrorSync(error)}`,
  );

export const parseMemoSummaryCommand = (
  paths: ReadonlyArray<string>,
): Either.Either<VoiceEvalCommand, string> => {
  const [subcommand = "", ...tokens] = paths;
  const { positionals, flags } = parseEvalFlags(tokens);

  if (subcommand === "validate") {
    if (flags.size > 0) return Either.left("memo-summary validate takes no flags");

    return Either.map(
      singlePositional(positionals, "fixture directory"),
      (directory): VoiceEvalCommand => ({ _tag: "memoSummaryValidate", directory }),
    );
  }
  if (subcommand === "rescore") {
    return Either.flatMap(singlePositional(positionals, "report"), (report) =>
      Either.map(
        decodeFlags(RescoreFlagsSchema, flags),
        ({ out }): VoiceEvalCommand => ({ _tag: "memoSummaryRescore", options: { report, out } }),
      ),
    );
  }
  if (subcommand !== "run") {
    return Either.left(`Unknown memo-summary command "${Array.join(paths, " ")}"`);
  }

  return Either.flatMap(singlePositional(positionals, "fixture directory"), (directory) =>
    Either.map(
      decodeFlags(RunFlagsSchema, flags),
      (decoded): VoiceEvalCommand => ({
        _tag: "memoSummaryRun",
        options: {
          directory,
          runs: decoded.runs,
          model: decoded.model,
          out: decoded.out,
          judge: decoded.judge,
          allowPaid: decoded["allow-paid"],
        },
      }),
    ),
  );
};
