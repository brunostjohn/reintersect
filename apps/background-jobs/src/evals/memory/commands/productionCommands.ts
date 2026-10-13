import { BunCommandExecutor } from "@effect/platform-bun";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Console, Effect, Layer, Option, Schema } from "effect";
import { REASONING_EFFORTS } from "#ai";
import { parseEvalFlags } from "#evals/flags";
import { runProductionCompare } from "#evals/memory/production/compare";
import { exportProductionCorpus, productionExportSummary } from "#evals/memory/production/export";
import { runProductionExtract } from "#evals/memory/production/extract";
import { runProductionGate } from "#evals/memory/production/gateRun";

export const PRODUCTION_EVAL_USAGE =
  "production-export --out=<ignoredDir> --workspace=<name>[,<name>] [--days=<1..30>] [--per-kind=<n>] [--max-windows=<n>] [--seed=<s>] [--slice-hours=<1..24>] [--owner=<displayName>] | production-extract <corpusDir> --out=<runDir> --model=<id> --cap=<usd> [--reasoning=<effort>] [--limit=<n>] [--concurrency=<1..16>] | production-gate <corpusDir> --labels=<referenceRunDir> --out=<dir> --cap=<usd> --usd-per-million-input=<n> [--usd-per-million-output=<n>] [--model=<jevModel>] [--limit=<n>] [--concurrency=<1..16>] | production-compare <corpusDir> <referenceRunDir> <candidateRunDir> --out=<dir> --cap=<usd> [--limit=<n>]";

const DEFAULT_DAYS = 28;

const MAX_DAYS = 30;

const DEFAULT_PER_KIND = 150;

const DEFAULT_SEED = "1";

const DEFAULT_SLICE_HOURS = 24;

const MAX_CONCURRENCY = 16;

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const decodePositiveInt = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.positive()),
);

const decodeDays = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, MAX_DAYS)),
);

const decodeSliceHours = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, DEFAULT_SLICE_HOURS)),
);

const decodeConcurrency = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, MAX_CONCURRENCY)),
);

const decodeUsd = Schema.decodeUnknownOption(Schema.NumberFromString.pipe(Schema.nonNegative()));

const decodeReasoning = Schema.decodeUnknownOption(Schema.Literal(...REASONING_EFFORTS));

const decodeNonEmpty = Schema.decodeUnknownOption(Schema.NonEmptyTrimmedString);

const decodeWorkspaces = Schema.decodeUnknownOption(
  Schema.compose(
    Schema.split(","),
    Schema.Array(Schema.compose(Schema.Trim, Schema.NonEmptyString)).pipe(Schema.minItems(1)),
  ),
);

const optionalFlag = <A>(
  value: string | undefined,
  decode: (input: string) => Option.Option<A>,
): Option.Option<A | undefined> => (value === undefined ? Option.some(undefined) : decode(value));

const productionExportCommand = (paths: readonly string[]) => {
  const { flags } = parseEvalFlags(paths);

  return Option.map(
    Option.all({
      outDir: decodeNonEmpty(flags.get("out")),
      workspaces: decodeWorkspaces(flags.get("workspace")),
      days: optionalFlag(flags.get("days"), decodeDays),
      perKind: optionalFlag(flags.get("per-kind"), decodePositiveInt),
      maxWindows: optionalFlag(flags.get("max-windows"), decodePositiveInt),
      sliceHours: optionalFlag(flags.get("slice-hours"), decodeSliceHours),
    }),
    ({ outDir, workspaces, days, perKind, maxWindows, sliceHours }) =>
      exportProductionCorpus({
        outDir,
        days: days ?? DEFAULT_DAYS,
        perKind: perKind ?? DEFAULT_PER_KIND,
        maxWindows: maxWindows ?? null,
        owner: flags.get("owner") ?? null,
        seed: flags.get("seed") ?? DEFAULT_SEED,
        sliceHours: sliceHours ?? DEFAULT_SLICE_HOURS,
        workspaces: Array.dedupe(workspaces),
      }).pipe(
        Effect.map(productionExportSummary),
        Effect.flatMap(printJson),
        Effect.provide(BunCommandExecutor.layer),
      ),
  );
};

export const productionCommandWithoutModel = (command: string, paths: readonly string[]) =>
  command === "production-export" ? productionExportCommand(paths) : Option.none();

const productionExtractCommand = (paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);

  return Option.map(
    Option.all({
      corpusDir: decodeNonEmpty(positionals[0]),
      runDir: decodeNonEmpty(flags.get("out")),
      model: decodeNonEmpty(flags.get("model")),
      capUsd: decodeUsd(flags.get("cap")),
      reasoning: optionalFlag(flags.get("reasoning"), decodeReasoning),
      limit: optionalFlag(flags.get("limit"), decodePositiveInt),
      concurrency: optionalFlag(flags.get("concurrency"), decodeConcurrency),
    }),
    (options) =>
      runProductionExtract(options).pipe(
        Effect.flatMap(printJson),
        Effect.provide(BunCommandExecutor.layer),
      ),
  );
};

const productionGateCommand = (paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);

  return Option.map(
    Option.all({
      corpusDir: decodeNonEmpty(positionals[0]),
      labelsDir: decodeNonEmpty(flags.get("labels")),
      outDir: decodeNonEmpty(flags.get("out")),
      model: optionalFlag(flags.get("model"), decodeNonEmpty),
      limit: optionalFlag(flags.get("limit"), decodePositiveInt),
      concurrency: optionalFlag(flags.get("concurrency"), decodeConcurrency),
      capUsd: decodeUsd(flags.get("cap")),
      inputPrice: decodeUsd(flags.get("usd-per-million-input")),
      outputPrice: optionalFlag(flags.get("usd-per-million-output"), decodeUsd),
    }),
    ({ inputPrice, outputPrice, ...options }) =>
      runProductionGate({
        ...options,
        pricing: { usdPerMillionInput: inputPrice, usdPerMillionOutput: outputPrice ?? 0 },
      }).pipe(
        Effect.flatMap(printJson),
        Effect.provide(Layer.mergeAll(TypeSafe.Default, BunCommandExecutor.layer)),
      ),
  );
};

const productionCompareCommand = (paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);

  return Option.map(
    Option.all({
      corpusDir: decodeNonEmpty(positionals[0]),
      referenceDir: decodeNonEmpty(positionals[1]),
      candidateDir: decodeNonEmpty(positionals[2]),
      outDir: decodeNonEmpty(flags.get("out")),
      limit: optionalFlag(flags.get("limit"), decodePositiveInt),
      capUsd: decodeUsd(flags.get("cap")),
    }),
    (options) =>
      runProductionCompare(options).pipe(
        Effect.flatMap(printJson),
        Effect.provide(BunCommandExecutor.layer),
      ),
  );
};

export const productionCommandWithModel = (command: string, paths: readonly string[]) => {
  if (command === "production-extract") return productionExtractCommand(paths);
  if (command === "production-gate") return productionGateCommand(paths);
  if (command === "production-compare") return productionCompareCommand(paths);

  return Option.none();
};
