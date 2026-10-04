import type { ReplyChainsCommand, RunFlags } from "#evals/chatImport/replyChains/types";
import { Array, Either, Option, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";

export const REPLY_CHAINS_USAGE =
  "reply-chains run [--offline] [--runs=<1..5>] [--seed=<n>] [--model=<id>] [--conversation-min=<0..1>] [--small-talk-max=<0..1>] [--substance-min=<0..1>] [--out=<run.json>] | reply-chains rescore <run.json> [--conversation-min=<0..1>] [--small-talk-max=<0..1>] [--substance-min=<0..1>] | reply-chains compare <baseline.json> <candidate.json>";

export class ReplyChainArgsError extends Schema.TaggedError<ReplyChainArgsError>()(
  "ReplyChainArgsError",
  { message: Schema.String },
) {}

const Probability = Schema.NumberFromString.pipe(Schema.between(0, 1));

const optionalProbability = Schema.optionalWith(Probability, { as: "Option" });

const ThresholdFlagsSchema = Schema.Struct({
  "conversation-min": optionalProbability,
  "small-talk-max": optionalProbability,
  "substance-min": optionalProbability,
});

const RunFlagsSchema = Schema.Struct({
  ...ThresholdFlagsSchema.fields,
  runs: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 5)), {
    default: () => 3,
  }),
  seed: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative()), {
    default: () => 1,
  }),
  model: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  offline: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const argsError = (message: string) =>
  new ReplyChainArgsError({ message: `${message}. Usage: ${REPLY_CHAINS_USAGE}` });

const decodeFlags = <A, I>(schema: Schema.Schema<A, I>, flags: ReadonlyMap<string, string>) =>
  Either.mapLeft(
    Schema.decodeUnknownEither(schema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(flags),
    ),
    (error) => argsError(`Invalid flags\n${ParseResult.TreeFormatter.formatErrorSync(error)}`),
  );

const thresholdFlags = (decoded: typeof ThresholdFlagsSchema.Type) => ({
  conversationMin: Option.getOrNull(decoded["conversation-min"]),
  smallTalkMax: Option.getOrNull(decoded["small-talk-max"]),
  substanceMin: Option.getOrNull(decoded["substance-min"]),
});

const parseRun = (tokens: ReadonlyArray<string>) => {
  const { positionals, flags } = parseEvalFlags(tokens);

  if (Array.isNonEmptyReadonlyArray(positionals)) {
    return Either.left(argsError(`run takes no positional arguments, got ${positionals[0]}`));
  }

  return Either.flatMap(decodeFlags(RunFlagsSchema, flags), (decoded) => {
    const run: RunFlags = {
      ...thresholdFlags(decoded),
      runs: decoded.runs,
      seed: decoded.seed,
      model: Option.getOrNull(decoded.model),
      offline: decoded.offline,
      out: Option.getOrNull(decoded.out),
    };

    if (run.offline && run.model !== null) {
      return Either.left(argsError("--offline makes no Jev calls; drop --model"));
    }

    return Either.right({ _tag: "run" as const, flags: run });
  });
};

const parseRescore = (tokens: ReadonlyArray<string>) => {
  const { positionals, flags } = parseEvalFlags(tokens);
  const [path, ...extra] = positionals;

  if (path === undefined || extra.length > 0) {
    return Either.left(argsError("rescore takes exactly one artifact path"));
  }

  return Either.map(decodeFlags(ThresholdFlagsSchema, flags), (decoded) => ({
    _tag: "rescore" as const,
    path,
    flags: thresholdFlags(decoded),
  }));
};

const parseCompare = (tokens: ReadonlyArray<string>) => {
  const { positionals, flags } = parseEvalFlags(tokens);
  const [baseline, candidate, ...extra] = positionals;

  if (baseline === undefined || candidate === undefined || extra.length > 0 || flags.size > 0) {
    return Either.left(argsError("compare takes exactly two artifact paths and no flags"));
  }

  return Either.right({ _tag: "compare" as const, baseline, candidate });
};

export const parseReplyChainsCommand = (
  paths: ReadonlyArray<string>,
): Either.Either<ReplyChainsCommand, ReplyChainArgsError> => {
  const [subcommand, ...tokens] = paths;

  if (subcommand === "run") return parseRun(tokens);
  if (subcommand === "rescore") return parseRescore(tokens);
  if (subcommand === "compare") return parseCompare(tokens);

  return Either.left(argsError(`Unknown reply-chains command "${subcommand ?? ""}"`));
};
