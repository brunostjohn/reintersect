import type { MemoryBenchBenchmarkReport, MemoryBenchScoreRow } from "#evals/memory/bench/report";
import type { MemoryBenchmark } from "#evals/memory/bench/types";
import { Array, Effect, Equivalence, HashMap, Option, pipe, Schema } from "effect";
import { distinctOf, memoryBenchReport } from "#evals/memory/bench/report";
import { readMemoryBenchArtifacts } from "#evals/memory/bench/runArtifact";

const MEMORY_BENCH_COMPARE_TOLERANCE_POINTS = 2;

const POINTS_PER_UNIT = 100;

class MemoryBenchCompareMissingError extends Schema.TaggedError<MemoryBenchCompareMissingError>()(
  "MemoryBenchCompareMissingError",
  { benchmark: Schema.String, outDir: Schema.String },
) {}

export interface MemoryBenchCompareOptions {
  readonly baselineDir: string;
  readonly benchmark: MemoryBenchmark;
  readonly candidateDir: string;
}

export interface MemoryBenchCompareRow {
  readonly category: string;
  readonly baseline: number | null;
  readonly candidate: number | null;
  readonly deltaPoints: number | null;
  readonly baselineRecall: number | null;
  readonly candidateRecall: number | null;
  readonly candidateHopHits: number | null;
}

const points = (value: number | null) =>
  value === null ? null : Math.round(value * POINTS_PER_UNIT * 10) / 10;

const deltaPoints = (baseline: number | null, candidate: number | null) =>
  baseline === null || candidate === null
    ? null
    : Math.round((candidate - baseline) * POINTS_PER_UNIT * 10) / 10;

const compareRows = (
  baseline: MemoryBenchScoreRow,
  candidate: MemoryBenchScoreRow,
): MemoryBenchCompareRow => ({
  category: candidate.category,
  baseline: points(baseline.scoreMean),
  candidate: points(candidate.scoreMean),
  deltaPoints: deltaPoints(baseline.scoreMean, candidate.scoreMean),
  baselineRecall: baseline.retrievalRecallMean,
  candidateRecall: candidate.retrievalRecallMean,
  candidateHopHits: candidate.hopHitsMean,
});

const reportFor = Effect.fn("evals.memory.bench.compare.report")(function* (
  benchmark: MemoryBenchmark,
  outDir: string,
) {
  const artifacts = yield* readMemoryBenchArtifacts(outDir);
  const report = memoryBenchReport({ artifacts, benchmark, outDir });
  const entry = Array.findFirst(report.benchmarks, (item) => item.benchmark === benchmark);

  if (Option.isNone(entry)) return yield* new MemoryBenchCompareMissingError({ benchmark, outDir });

  return {
    ...entry.value,
    caseIds: distinctOf(
      Array.filter(artifacts, (artifact) => artifact.benchmark === benchmark),
      (artifact) => artifact.caseId,
    ),
  } satisfies MemoryBenchComparedReport;
});

export interface MemoryBenchComparedReport
  extends Pick<
    MemoryBenchBenchmarkReport,
    | "answerModels"
    | "cases"
    | "categories"
    | "judgeModels"
    | "overall"
    | "promptVersions"
    | "retrievalModes"
    | "routes"
  > {
  readonly caseIds: ReadonlyArray<string>;
}

interface MemoryBenchIdentityField {
  readonly field: string;
  readonly read: (report: MemoryBenchComparedReport) => ReadonlyArray<string>;
}

const MEMORY_BENCH_IDENTITY_FIELDS: ReadonlyArray<MemoryBenchIdentityField> = [
  { field: "scored case ids", read: (report) => report.caseIds },
  { field: "scored case count", read: (report) => [report.cases.toString()] },
  { field: "answer model", read: (report) => report.answerModels },
  { field: "judge model", read: (report) => report.judgeModels },
  { field: "retrieval mode", read: (report) => report.retrievalModes },
  { field: "prompt version", read: (report) => report.promptVersions },
  { field: "extraction route", read: (report) => report.routes },
];

const sameValues = Array.getEquivalence(Equivalence.string);

export interface CompareMemoryBenchReportsOptions {
  readonly baseline: MemoryBenchComparedReport;
  readonly baselineDir: string;
  readonly benchmark: MemoryBenchmark;
  readonly candidate: MemoryBenchComparedReport;
  readonly candidateDir: string;
}

export const compareMemoryBenchReports = ({
  baseline,
  baselineDir,
  benchmark,
  candidate,
  candidateDir,
}: CompareMemoryBenchReportsOptions) => {
  const baselineByCategory = HashMap.fromIterable(
    Array.map(baseline.categories, (row) => [row.category, row] as const),
  );
  const categories = pipe(
    candidate.categories,
    Array.filterMap((row) =>
      Option.map(HashMap.get(baselineByCategory, row.category), (before) =>
        compareRows(before, row),
      ),
    ),
  );
  const overall = compareRows(baseline.overall, candidate.overall);
  const overallRose = overall.deltaPoints !== null && overall.deltaPoints > 0;
  const drops = Array.filter(
    categories,
    (row) => row.deltaPoints !== null && row.deltaPoints < -MEMORY_BENCH_COMPARE_TOLERANCE_POINTS,
  );
  const identity = Array.map(MEMORY_BENCH_IDENTITY_FIELDS, ({ field, read }) => ({
    field,
    baseline: read(baseline),
    candidate: read(candidate),
  }));
  const failures = [
    ...Array.filterMap(identity, (row) =>
      sameValues(row.baseline, row.candidate)
        ? Option.none()
        : Option.some(
            `the runs disagree on the ${row.field}: ${Array.join(row.baseline, ", ")} against ${Array.join(row.candidate, ", ")}`,
          ),
    ),
    ...(overallRose ? [] : ["the overall score did not rise"]),
    ...Array.map(
      drops,
      (row) => `${row.category} dropped ${Math.abs(row.deltaPoints ?? 0)} points`,
    ),
  ];

  return {
    benchmark,
    baselineDir,
    candidateDir,
    baselineCases: baseline.cases,
    candidateCases: candidate.cases,
    tolerancePoints: MEMORY_BENCH_COMPARE_TOLERANCE_POINTS,
    identity,
    overall,
    categories,
    passed: failures.length === 0,
    failures,
  };
};

export type MemoryBenchComparison = ReturnType<typeof compareMemoryBenchReports>;

export const memoryBenchCompare = Effect.fn("evals.memory.bench.compare")(function* ({
  baselineDir,
  benchmark,
  candidateDir,
}: MemoryBenchCompareOptions) {
  const baseline = yield* reportFor(benchmark, baselineDir);
  const candidate = yield* reportFor(benchmark, candidateDir);

  return compareMemoryBenchReports({ baseline, baselineDir, benchmark, candidate, candidateDir });
});

const cell = (value: number | null) => (value === null ? "-" : value.toFixed(1));

const recall = (value: number | null) => (value === null ? "-" : value.toFixed(2));

export const renderMemoryBenchComparison = (comparison: MemoryBenchComparison) =>
  [
    `### ${comparison.benchmark}: ${comparison.candidateDir} against ${comparison.baselineDir}`,
    "| category | baseline | candidate | delta | recall before | recall after | hop hits |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...Array.map(
      [...comparison.categories, comparison.overall],
      (row) =>
        `| ${row.category} | ${cell(row.baseline)} | ${cell(row.candidate)} | ${cell(row.deltaPoints)} | ${recall(row.baselineRecall)} | ${recall(row.candidateRecall)} | ${recall(row.candidateHopHits)} |`,
    ),
    comparison.passed
      ? "verdict: passed"
      : `verdict: failed (${Array.join(comparison.failures, "; ")})`,
  ].join("\n");
