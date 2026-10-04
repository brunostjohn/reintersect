import type { GroupingCommand, GroupingRunOptions } from "#evals/slack/grouping/types";
import { Array, Either, HashSet, Option, ParseResult, Record, Schema } from "effect";
import { REASONING_EFFORTS } from "#ai";
import { ChatImportGroupingProviderOrderSchema } from "#chatImport/grouping/config";
import { GroupingRevealSchema } from "#evals/slack/grouping/types";

export const SLACK_GROUPING_USAGE =
  "grouping run [--sizes 120,400,905] [--seeds 1,2,3] [--reveal sample|none|export] [--sweep-pages <n>] [--probe-budget <n>] [--probe] [--offline] [--naming-model <id>] [--naming-provider <slug,...>] [--naming-reasoning <effort>] [--escalation jev|llm] [--escalation-model <id>] [--escalation-provider <slug,...>] [--escalation-reasoning <effort>] [--embedding-model <id>|none] [--stub-naming] [--stub-escalation] [--judge] [--out <run.json>] | grouping compare <baseline.json> <candidate.json>";

export class SlackGroupingArgsError extends Schema.TaggedError<SlackGroupingArgsError>()(
  "SlackGroupingArgsError",
  { message: Schema.String },
) {}

const VALUE_FLAGS = HashSet.make(
  "sizes",
  "seeds",
  "reveal",
  "sweep-pages",
  "probe-budget",
  "naming-model",
  "naming-provider",
  "naming-reasoning",
  "escalation",
  "escalation-model",
  "escalation-provider",
  "escalation-reasoning",
  "embedding-model",
  "out",
);

const MODEL_FLAGS = [
  "naming-model",
  "naming-provider",
  "naming-reasoning",
  "escalation",
  "escalation-model",
  "escalation-provider",
  "escalation-reasoning",
  "embedding-model",
] as const;

const STAGE_FLAGS = {
  "stub-naming": ["naming-model", "naming-provider", "naming-reasoning"],
  "stub-escalation": [
    "escalation",
    "escalation-model",
    "escalation-provider",
    "escalation-reasoning",
  ],
} as const;

const STUB_FLAGS = ["stub-naming", "stub-escalation"] as const;

const SWEEP_FLAGS = ["sweep-pages", "probe-budget"] as const;

const JUDGE_FLAG = "judge";

const NO_EMBEDDINGS = "none";

const FLAG_TOKEN = /^--([a-z][a-z-]*)(?:=(.*))?$/s;

type FlagEntry = readonly [string, string];

const argsError = (message: string) =>
  Either.left(
    new SlackGroupingArgsError({ message: `${message}. Usage: ${SLACK_GROUPING_USAGE}` }),
  );

const collectFlags = (
  tokens: ReadonlyArray<string>,
  entries: ReadonlyArray<FlagEntry>,
): Either.Either<ReadonlyArray<FlagEntry>, SlackGroupingArgsError> => {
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

const commaSeparated = <A>(item: Schema.Schema<A, string>) =>
  Schema.compose(Schema.split(","), Schema.Array(item).pipe(Schema.minItems(1)));

const CountSchema = Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative());

const RunFlagsSchema = Schema.Struct({
  sizes: Schema.optionalWith(
    commaSeparated(Schema.compose(Schema.NumberFromString, Schema.Literal(120, 400, 905, 2000))),
    { default: () => [120, 400, 905] as const },
  ),
  seeds: Schema.optionalWith(commaSeparated(CountSchema), { default: () => [1, 2, 3] }),
  reveal: Schema.optionalWith(GroupingRevealSchema, { default: () => "sample" as const }),
  "sweep-pages": Schema.optionalWith(CountSchema, { as: "Option" }),
  "probe-budget": Schema.optionalWith(CountSchema, { as: "Option" }),
  probe: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  offline: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  "naming-model": Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  "naming-provider": Schema.optionalWith(ChatImportGroupingProviderOrderSchema, { as: "Option" }),
  "naming-reasoning": Schema.optionalWith(Schema.Literal(...REASONING_EFFORTS), { as: "Option" }),
  escalation: Schema.optionalWith(Schema.Literal("jev", "llm"), { as: "Option" }),
  "escalation-model": Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  "escalation-provider": Schema.optionalWith(ChatImportGroupingProviderOrderSchema, {
    as: "Option",
  }),
  "escalation-reasoning": Schema.optionalWith(Schema.Literal(...REASONING_EFFORTS), {
    as: "Option",
  }),
  "embedding-model": Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  "stub-naming": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  "stub-escalation": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  judge: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

type RunFlags = typeof RunFlagsSchema.Type;

const toRunOptions = (
  flags: RunFlags,
): Either.Either<GroupingRunOptions, SlackGroupingArgsError> => {
  const modelFlags = Array.appendAll(
    Array.filter(MODEL_FLAGS, (name) => Option.isSome<unknown>(flags[name])),
    flags.judge ? [JUDGE_FLAG] : [],
  );

  if (flags.offline && Array.isNonEmptyReadonlyArray(modelFlags)) {
    return argsError(`--offline makes no model calls; drop --${Array.join(modelFlags, ", --")}`);
  }

  const stubFlags = Array.filter(STUB_FLAGS, (name) => flags[name]);

  if (flags.offline && Array.isNonEmptyReadonlyArray(stubFlags)) {
    return argsError(
      `--offline already stubs every stage; drop --${Array.join(stubFlags, ", --")}`,
    );
  }

  const unusedStageFlags = Array.flatMap(stubFlags, (stub) =>
    Array.map(
      Array.filter(STAGE_FLAGS[stub], (name) => Option.isSome<unknown>(flags[name])),
      (name) => `--${stub} skips --${name}`,
    ),
  );

  if (Array.isNonEmptyReadonlyArray(unusedStageFlags)) {
    return argsError(Array.join(unusedStageFlags, ", "));
  }

  const unusedSweepFlags = Array.filter(SWEEP_FLAGS, (name) => Option.isSome(flags[name]));

  if (flags.reveal !== "sample" && Array.isNonEmptyReadonlyArray(unusedSweepFlags)) {
    return argsError(
      `--${Array.join(unusedSweepFlags, ", --")} only applies to --reveal sample, not --reveal ${flags.reveal}`,
    );
  }

  const embeddingModel = Option.filter(flags["embedding-model"], (id) => id !== NO_EMBEDDINGS);

  return Either.right({
    sizes: Array.dedupe(flags.sizes),
    seeds: Array.dedupe(flags.seeds),
    reveal: flags.reveal,
    sweepPages: flags["sweep-pages"],
    probeBudget: flags["probe-budget"],
    probe: flags.probe,
    offline: flags.offline,
    namingModel: flags["naming-model"],
    namingProviderOrder: flags["naming-provider"],
    namingReasoningEffort: flags["naming-reasoning"],
    escalation: flags.escalation,
    escalationModel: flags["escalation-model"],
    escalationProviderOrder: flags["escalation-provider"],
    escalationReasoningEffort: flags["escalation-reasoning"],
    embeddingModel,
    embeddings: !(flags.offline || Option.contains(flags["embedding-model"], NO_EMBEDDINGS)),
    stubs: {
      naming: flags.offline || flags["stub-naming"],
      escalation: flags.offline || flags["stub-escalation"],
    },
    judge: flags.judge,
    out: flags.out,
  });
};

const parseRunOptions = (tokens: ReadonlyArray<string>) =>
  Either.flatMap(collectFlags(tokens, []), (entries) =>
    Schema.decodeUnknownEither(RunFlagsSchema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(entries),
    ).pipe(
      Either.mapLeft(
        (error) =>
          new SlackGroupingArgsError({
            message: `Invalid grouping run flags. Usage: ${SLACK_GROUPING_USAGE}\n${ParseResult.TreeFormatter.formatErrorSync(error)}`,
          }),
      ),
      Either.flatMap(toRunOptions),
    ),
  );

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

export const parseGroupingCommand = (
  paths: ReadonlyArray<string>,
): Either.Either<GroupingCommand, SlackGroupingArgsError> => {
  const [subcommand, ...tokens] = paths;

  if (subcommand === "run") {
    return Either.map(parseRunOptions(tokens), (options) => ({ _tag: "run" as const, options }));
  }
  if (subcommand === "compare") {
    return Either.map(parseCompareOptions(tokens), (options) => ({
      _tag: "compare" as const,
      options,
    }));
  }

  return argsError(`Unknown grouping command "${subcommand ?? ""}"`);
};
