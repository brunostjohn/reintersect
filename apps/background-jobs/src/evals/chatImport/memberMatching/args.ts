import type { MatchingCommand, MatchingRunOptions } from "#evals/chatImport/memberMatching/types";
import { Array, Either, HashSet, Option, ParseResult, Record, Schema } from "effect";
import { REASONING_EFFORTS } from "#ai";
import {
  MatchingCategorySchema,
  MatchingSplitSchema,
} from "#evals/chatImport/memberMatching/types";

export const MEMBER_MATCHING_USAGE =
  "matching validate | matching run [--offline] [--split dev|held-out|all] [--classifier jev|llm] [--model <id>] [--reasoning <effort>] [--jev-model <id>] [--runs <1..5>] [--seed <n>] [--categories <category,...>] [--out <run.json>] | matching rescore <run.json> [--floor high|medium] [--guards on|off] [--with <other-run.json>] [--with-min-same <0..1>] | matching compare <baseline.json> <candidate.json>";

export class MemberMatchingArgsError extends Schema.TaggedError<MemberMatchingArgsError>()(
  "MemberMatchingArgsError",
  { message: Schema.String },
) {}

const VALUE_FLAGS = HashSet.make(
  "classifier",
  "model",
  "reasoning",
  "jev-model",
  "runs",
  "seed",
  "split",
  "categories",
  "out",
  "floor",
  "guards",
  "with",
  "with-min-same",
);

const MODEL_FLAGS = ["classifier", "model", "reasoning", "jev-model", "runs"] as const;

const FLAG_TOKEN = /^--([a-z][a-z-]*)(?:=(.*))?$/s;

type FlagEntry = readonly [string, string];

const argsError = (message: string) =>
  Either.left(
    new MemberMatchingArgsError({ message: `${message}. Usage: ${MEMBER_MATCHING_USAGE}` }),
  );

const collectFlags = (
  tokens: ReadonlyArray<string>,
  entries: ReadonlyArray<FlagEntry>,
): Either.Either<ReadonlyArray<FlagEntry>, MemberMatchingArgsError> => {
  const [token, ...rest] = tokens;

  if (token === undefined) return Either.right(entries);

  const match = FLAG_TOKEN.exec(token);

  if (match === null) return argsError(`Unexpected argument "${token}"`);

  const [, name = "", inline] = match;

  if (inline !== undefined) return collectFlags(rest, Array.append(entries, [name, inline]));
  if (!HashSet.has(VALUE_FLAGS, name)) {
    return collectFlags(rest, Array.append(entries, [name, "true"]));
  }

  const [value, ...remaining] = rest;

  if (value === undefined || value.startsWith("--")) return argsError(`--${name} needs a value`);

  return collectFlags(remaining, Array.append(entries, [name, value]));
};

const RunFlagsSchema = Schema.Struct({
  offline: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  classifier: Schema.optionalWith(Schema.Literal("jev", "llm"), { as: "Option" }),
  model: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  reasoning: Schema.optionalWith(Schema.Literal(...REASONING_EFFORTS), { as: "Option" }),
  "jev-model": Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  runs: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 5)), {
    as: "Option",
  }),
  seed: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative()), {
    default: () => 1,
  }),
  split: Schema.optionalWith(MatchingSplitSchema, { default: () => "dev" as const }),
  categories: Schema.optionalWith(
    Schema.compose(
      Schema.split(","),
      Schema.Array(MatchingCategorySchema).pipe(Schema.minItems(1)),
    ),
    { as: "Option" },
  ),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const DEFAULT_ONLINE_RUNS = 3;

const toRunOptions = (
  flags: typeof RunFlagsSchema.Type,
): Either.Either<MatchingRunOptions, MemberMatchingArgsError> => {
  const modelFlags = Array.filter(MODEL_FLAGS, (name) => Option.isSome<unknown>(flags[name]));

  if (flags.offline && Array.isNonEmptyReadonlyArray(modelFlags)) {
    return argsError(
      `--offline makes no model calls and runs once; drop --${Array.join(modelFlags, ", --")}`,
    );
  }

  return Either.right({
    offline: flags.offline,
    classifier: flags.classifier,
    model: flags.model,
    reasoning: flags.reasoning,
    jevModel: flags["jev-model"],
    runs: flags.offline ? 1 : Option.getOrElse(flags.runs, () => DEFAULT_ONLINE_RUNS),
    seed: flags.seed,
    split: flags.split,
    categories: Array.dedupe(Option.getOrElse(flags.categories, () => [])),
    out: flags.out,
  });
};

interface DecodeFlagsOptions<A, I> {
  readonly schema: Schema.Schema<A, I>;
  readonly command: string;
  readonly tokens: ReadonlyArray<string>;
}

const decodeFlags = <A, I>({ schema, command, tokens }: DecodeFlagsOptions<A, I>) =>
  Either.flatMap(collectFlags(tokens, []), (entries) =>
    Schema.decodeUnknownEither(schema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(entries),
    ).pipe(
      Either.mapLeft(
        (error) =>
          new MemberMatchingArgsError({
            message: `Invalid matching ${command} flags. Usage: ${MEMBER_MATCHING_USAGE}\n${ParseResult.TreeFormatter.formatErrorSync(error)}`,
          }),
      ),
    ),
  );

const parseRunOptions = (tokens: ReadonlyArray<string>) =>
  Either.flatMap(decodeFlags({ schema: RunFlagsSchema, command: "run", tokens }), toRunOptions);

const RescoreFlagsSchema = Schema.Struct({
  floor: Schema.optionalWith(Schema.Literal("high", "medium"), { default: () => "high" as const }),
  guards: Schema.optionalWith(Schema.Literal("on", "off"), { default: () => "on" as const }),
  with: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  "with-min-same": Schema.optionalWith(Schema.NumberFromString.pipe(Schema.between(0, 1)), {
    as: "Option",
  }),
});

const parseRescoreOptions = (tokens: ReadonlyArray<string>) => {
  const [artifact, ...flagTokens] = tokens;

  if (artifact === undefined || artifact.startsWith("--")) {
    return argsError("rescore takes the artifact path first");
  }

  const decoded = decodeFlags({
    schema: RescoreFlagsSchema,
    command: "rescore",
    tokens: flagTokens,
  });

  return Either.flatMap(decoded, (flags) =>
    Option.isSome(flags["with-min-same"]) && Option.isNone(flags.with)
      ? argsError("--with-min-same needs --with")
      : Either.right({
          artifact,
          floor: flags.floor,
          guards: flags.guards === "on",
          partner: flags.with,
          partnerMinSame: Option.getOrElse(flags["with-min-same"], () => 0),
        }),
  );
};

const parseCompareOptions = (tokens: ReadonlyArray<string>) => {
  const [baseline, candidate, ...extra] = tokens;

  if (baseline === undefined || candidate === undefined || extra.length > 0) {
    return argsError("compare takes exactly two artifact paths");
  }
  if (baseline.startsWith("--") || candidate.startsWith("--")) {
    return argsError("compare takes no flags");
  }

  return Either.right({ baseline, candidate });
};

export const parseMatchingCommand = (
  paths: ReadonlyArray<string>,
): Either.Either<MatchingCommand, MemberMatchingArgsError> => {
  const [subcommand, ...tokens] = paths;

  if (subcommand === "validate") {
    return Array.isEmptyReadonlyArray(tokens)
      ? Either.right({ _tag: "validate" as const })
      : argsError("validate takes no arguments");
  }
  if (subcommand === "run") {
    return Either.map(parseRunOptions(tokens), (options) => ({ _tag: "run" as const, options }));
  }
  if (subcommand === "rescore") {
    return Either.map(parseRescoreOptions(tokens), (options) => ({
      _tag: "rescore" as const,
      options,
    }));
  }
  if (subcommand === "compare") {
    return Either.map(parseCompareOptions(tokens), (options) => ({
      _tag: "compare" as const,
      options,
    }));
  }

  return argsError(`Unknown matching command "${subcommand ?? ""}"`);
};
