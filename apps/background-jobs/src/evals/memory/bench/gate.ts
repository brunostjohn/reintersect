import type { MemoryBenchScoreRow } from "#evals/memory/bench/report";
import type { MemoryBenchArtifact } from "#evals/memory/bench/runArtifact";
import type { MemoryBenchmark } from "#evals/memory/bench/types";
import { Array, Console, Effect, Option, pipe, Schema } from "effect";
import { distinctOf, memoryBenchReport } from "#evals/memory/bench/report";
import {
  readMemoryBenchArtifacts,
  readMemoryBenchStoppedBenchmarks,
} from "#evals/memory/bench/runArtifact";

const MEMORY_BENCH_GATE_DEFAULT_CASES = 3;

const MEMORY_BENCH_GATE_LOCOMO_PLUS_CASES = 1;

export const MEM0_PAPER_SINGLE_HOP = 67.13;

export const MEM0_PAPER_MULTI_HOP = 51.15;

export const MEM0_PAPER_OPEN_DOMAIN = 72.93;

export const MEM0_PAPER_TEMPORAL = 55.51;

export const MEMORY_BENCH_GATE_TOLERANCE_POINTS = 10;

const MEMORY_BENCH_GATE_MIN_RETRIEVAL_RECALL = 0.7;

const MEMORY_BENCH_GATE_MIN_CUE_RETRIEVAL = 0.7;

export const MEMORY_BENCH_GATE_MIN_SCORED = 10;

const PERCENT = 100;

const GATED_CATEGORIES = [
  { category: "single-hop", published: MEM0_PAPER_SINGLE_HOP },
  { category: "multi-hop", published: MEM0_PAPER_MULTI_HOP },
  { category: "open-domain", published: MEM0_PAPER_OPEN_DOMAIN },
  { category: "temporal", published: MEM0_PAPER_TEMPORAL },
] as const;

export class MemoryBenchGateFailedError extends Schema.TaggedError<MemoryBenchGateFailedError>()(
  "MemoryBenchGateFailedError",
  { failures: Schema.Array(Schema.String), message: Schema.String, outDir: Schema.String },
) {}

const gateFailureMessage = (outDir: string, failures: ReadonlyArray<string>) =>
  `bench-gate ${outDir} failed ${failures.length} checks:\n${Array.join(
    Array.map(failures, (failure) => `- ${failure}`),
    "\n",
  )}`;

export interface MemoryBenchGateThreshold {
  readonly name: string;
  readonly minimum: number;
  readonly measured: number | null;
  readonly denominator: number;
  readonly passed: boolean;
}

interface MemoryBenchGateCellOptions {
  readonly denominator: number;
  readonly measured: number | null;
  readonly minimum: number;
  readonly name: string;
}

const gateThreshold = ({
  denominator,
  measured,
  minimum,
  name,
}: MemoryBenchGateCellOptions): MemoryBenchGateThreshold => ({
  name,
  minimum,
  measured,
  denominator,
  passed: measured !== null && measured >= minimum && denominator >= MEMORY_BENCH_GATE_MIN_SCORED,
});

type MemoryBenchGateRead = (entry: MemoryBenchScoreRow) => number | null;

const measuredOf = (row: Option.Option<MemoryBenchScoreRow>, read: MemoryBenchGateRead) =>
  Option.getOrNull(Option.flatMap(row, (entry) => Option.fromNullable(read(entry))));

const scoredOf = (row: Option.Option<MemoryBenchScoreRow>) =>
  Option.getOrElse(
    Option.map(row, (entry) => entry.scored),
    () => 0,
  );

interface MemoryBenchGateRowOptions {
  readonly minimum: number;
  readonly name: string;
  readonly read: MemoryBenchGateRead;
  readonly row: Option.Option<MemoryBenchScoreRow>;
}

const threshold = ({ minimum, name, read, row }: MemoryBenchGateRowOptions) =>
  gateThreshold({
    denominator: scoredOf(row),
    measured: measuredOf(row, read),
    minimum,
    name,
  });

const scorePercent = (entry: MemoryBenchScoreRow) =>
  entry.scoreMean === null ? null : entry.scoreMean * PERCENT;

const categoryRow = (rows: ReadonlyArray<MemoryBenchScoreRow>, category: string) =>
  Array.findFirst(rows, (entry) => entry.category === category);

const benchmarkOf = (report: ReturnType<typeof memoryBenchReport>, benchmark: MemoryBenchmark) =>
  Array.findFirst(report.benchmarks, (entry) => entry.benchmark === benchmark);

const artifactsOf = (artifacts: ReadonlyArray<MemoryBenchArtifact>, benchmark: string) =>
  Array.filter(artifacts, (artifact) => artifact.benchmark === benchmark);

interface IntegrityOptions {
  readonly artifacts: ReadonlyArray<MemoryBenchArtifact>;
  readonly cases: number;
  readonly gated: ReadonlyArray<MemoryBenchArtifact>;
  readonly stopped: ReadonlyArray<string>;
}

const retrievalSettings = (artifact: MemoryBenchArtifact) =>
  pipe(
    artifact.answers,
    Array.map(({ retrieval }) => `hops ${retrieval.hops}`),
    Array.dedupe,
    Array.join(" | "),
  );

const agreementFailures = (artifacts: ReadonlyArray<MemoryBenchArtifact>) =>
  pipe(
    [
      {
        field: "retrieval mode",
        values: distinctOf(artifacts, (artifact) => artifact.retrievalMode),
      },
      {
        field: "prompt version",
        values: distinctOf(artifacts, (artifact) => artifact.promptVersion),
      },
      { field: "retrieval settings", values: distinctOf(artifacts, retrievalSettings) },
      { field: "answer model", values: distinctOf(artifacts, (artifact) => artifact.answerModel) },
      { field: "judge model", values: distinctOf(artifacts, (artifact) => artifact.judgeModel) },
      { field: "extraction route", values: distinctOf(artifacts, (artifact) => artifact.route) },
      {
        field: "extraction model",
        values: distinctOf(
          Array.filterMap(artifacts, (artifact) => Option.fromNullable(artifact.ingest.model)),
          (model) => model,
        ),
      },
    ],
    Array.filterMap(({ field, values }) =>
      values.length > 1
        ? Option.some(`the artifacts disagree on the ${field}: ${Array.join(values, ", ")}`)
        : Option.none(),
    ),
  );

const integrityFailures = ({ artifacts, cases, gated, stopped }: IntegrityOptions) => {
  const locomo = artifactsOf(artifacts, "locomo");
  const locomoPlus = artifactsOf(artifacts, "locomo-plus");

  return [
    ...Array.map(
      stopped,
      (benchmark) => `${benchmark} stopped before it finished, so its artifacts are partial`,
    ),
    ...(locomo.length < cases
      ? [`the gate needs ${cases} LoCoMo artifacts and found ${locomo.length}`]
      : []),
    ...(locomoPlus.length < MEMORY_BENCH_GATE_LOCOMO_PLUS_CASES
      ? [
          `the gate needs ${MEMORY_BENCH_GATE_LOCOMO_PLUS_CASES} LoCoMo-Plus artifact and found ${locomoPlus.length}`,
        ]
      : []),
    ...agreementFailures(gated),
  ];
};

const gateThresholds = (report: ReturnType<typeof memoryBenchReport>) => {
  const locomo = benchmarkOf(report, "locomo");
  const locomoPlus = benchmarkOf(report, "locomo-plus");
  const categories = Option.getOrElse(
    Option.map(locomo, (entry) => entry.categories),
    () => Array.empty<MemoryBenchScoreRow>(),
  );

  return [
    ...Array.map(GATED_CATEGORIES, ({ category, published }) =>
      threshold({
        minimum: published - MEMORY_BENCH_GATE_TOLERANCE_POINTS,
        name: `locomo ${category}`,
        read: scorePercent,
        row: categoryRow(categories, category),
      }),
    ),
    threshold({
      minimum: MEMORY_BENCH_GATE_MIN_RETRIEVAL_RECALL,
      name: "locomo retrieval recall",
      read: (entry) => entry.retrievalRecallMean,
      row: Option.map(locomo, (entry) => entry.overall),
    }),
    gateThreshold({
      denominator: Option.getOrElse(
        Option.map(locomoPlus, (entry) => entry.cueQuestions),
        () => 0,
      ),
      measured: Option.getOrNull(
        Option.flatMap(locomoPlus, (entry) => Option.fromNullable(entry.cueRetrievedRate)),
      ),
      minimum: MEMORY_BENCH_GATE_MIN_CUE_RETRIEVAL,
      name: "locomo-plus cue retrieval",
    }),
  ];
};

const thresholdFailure = (entry: MemoryBenchGateThreshold) =>
  `${entry.name} is ${entry.measured === null ? "not measured" : entry.measured.toFixed(2)} against a minimum of ${entry.minimum.toFixed(2)} over ${entry.denominator} scored questions${entry.denominator < MEMORY_BENCH_GATE_MIN_SCORED ? `, below the ${MEMORY_BENCH_GATE_MIN_SCORED} the gate needs` : ""}`;

export interface MemoryBenchGateOptions {
  readonly cases?: number | undefined;
  readonly outDir: string;
}

export const memoryBenchGate = Effect.fn("evals.memory.bench.gate")(function* ({
  cases = MEMORY_BENCH_GATE_DEFAULT_CASES,
  outDir,
}: MemoryBenchGateOptions) {
  const artifacts = yield* readMemoryBenchArtifacts(outDir);
  const stopped = yield* readMemoryBenchStoppedBenchmarks(outDir);
  const gated = [
    ...Array.take(artifactsOf(artifacts, "locomo"), cases),
    ...artifactsOf(artifacts, "locomo-plus"),
  ];
  const integrity = integrityFailures({ artifacts, cases, gated, stopped });
  const report = memoryBenchReport({ artifacts: gated, benchmark: null, outDir });
  const thresholds = Array.isEmptyReadonlyArray(integrity)
    ? gateThresholds(report)
    : Array.empty<MemoryBenchGateThreshold>();
  const failures = [
    ...integrity,
    ...Array.filterMap(thresholds, (entry) =>
      entry.passed ? Option.none() : Option.some(thresholdFailure(entry)),
    ),
  ];
  const gate = {
    mode: "bench-gate" as const,
    outDir,
    cases,
    caseIds: distinctOf(gated, (artifact) => `${artifact.benchmark}/${artifact.caseId}`),
    integrity,
    thresholds,
    failures,
    passed: Array.isEmptyReadonlyArray(failures),
  };

  yield* Console.error(
    [
      `\n### bench-gate ${outDir}`,
      `cases scored: ${Array.join(gate.caseIds, ", ")}`,
      ...Array.map(
        thresholds,
        (entry) => `${entry.passed ? "pass" : "fail"} ${thresholdFailure(entry)}`,
      ),
      ...Array.map(integrity, (failure) => `fail ${failure}`),
    ].join("\n"),
  );

  if (!gate.passed) {
    return yield* new MemoryBenchGateFailedError({
      failures,
      message: gateFailureMessage(outDir, failures),
      outDir,
    });
  }

  return gate;
});
