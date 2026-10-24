import type { LaneCommand, LaneSuite } from "#evals/structuring/lanes/types";
import { Array, Either, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { LANE_SUITES } from "#evals/structuring/lanes/types";

export const LANE_EVAL_USAGE =
  "ambient dry-run | ambient run [--allow-paid] [--out=<dir>] | ambient grid --artifact=<run.json> | overlap dry-run | overlap run [--allow-paid] [--out=<dir>] | overlap rescore --artifact=<run.json>";

export const LANE_RESCORE_COMMAND: Readonly<Record<LaneSuite, string>> = {
  ambient: "grid",
  overlap: "rescore",
};

const RunFlagsSchema = Schema.Struct({
  "allow-paid": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const RescoreFlagsSchema = Schema.Struct({ artifact: Schema.NonEmptyTrimmedString });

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

export const laneSuiteOf = (command: string) =>
  Array.findFirst(LANE_SUITES, (suite) => suite === command);

export const parseLaneCommand = (
  suite: LaneSuite,
  paths: ReadonlyArray<string>,
): Either.Either<LaneCommand, string> => {
  const [subcommand = "", ...tokens] = paths;

  if (subcommand === "dry-run") {
    return Array.isNonEmptyReadonlyArray(tokens)
      ? Either.left(`${suite} dry-run takes no arguments`)
      : Either.right({ _tag: "laneDryRun", suite });
  }
  if (subcommand === "run") {
    return Either.map(
      decodeFlags(RunFlagsSchema, tokens),
      (flags): LaneCommand => ({
        _tag: "laneRun",
        suite,
        options: { allowPaid: flags["allow-paid"], out: flags.out },
      }),
    );
  }
  if (subcommand === LANE_RESCORE_COMMAND[suite]) {
    return Either.map(
      decodeFlags(RescoreFlagsSchema, tokens),
      (flags): LaneCommand => ({
        _tag: "laneRescore",
        suite,
        options: { artifact: flags.artifact },
      }),
    );
  }

  return Either.left(`Unknown ${suite} command "${Array.join(paths, " ")}"`);
};
