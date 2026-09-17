import type { MemoryBenchArtifact } from "#evals/memory/bench/runArtifact";
import type { MemoryBenchJudgement, MemoryBenchmark } from "#evals/memory/bench/types";
import { Array, Console, Effect, HashMap, Option, Order, pipe, Record } from "effect";
import {
  MEMORY_BENCH_DEVIATIONS,
  MEMORY_BENCH_SCORING_TARGET_NOTE,
  type MemoryBenchPublishedResult,
  memoryBenchPublished,
} from "#evals/memory/bench/published";
import { MEMORY_BENCHMARKS } from "#evals/memory/bench/types";
import { mean, percentile, sumOf } from "#evals/memory/runs/latency";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";

const LOCOMO_OWNER_HANDLE = "m1";

const MEMORY_BENCH_OWNER_SIDES = ["owner", "mixed", "other"] as const;

type MemoryBenchOwnerSide = (typeof MEMORY_BENCH_OWNER_SIDES)[number];

const OVERALL_ROW = "overall";

const P50_RANK = 0.5;

const P95_RANK = 0.95;

const HEADER = [
  "category",
  "n",
  "scored",
  "score",
  "f1",
  "bleu1",
  "recall",
  "hopHits",
  "ctxChars",
  "retrP50",
  "retrP95",
  "totalP50",
  "totalP95",
];

const meanOfDefined = (values: ReadonlyArray<number | null>) =>
  mean(Array.filterMap(values, Option.fromNullable));

interface MemoryBenchLatency {
  readonly p50Ms: number | null;
  readonly p95Ms: number | null;
}

const latencyOf = (durations: ReadonlyArray<number>): MemoryBenchLatency => ({
  p50Ms: percentile(durations, P50_RANK),
  p95Ms: percentile(durations, P95_RANK),
});

export const memoryBenchMeanScore = (judgements: ReadonlyArray<MemoryBenchJudgement>) =>
  mean(Array.map(judgements, (judgement) => judgement.score));

interface MemoryBenchScoredQuestion {
  readonly answer: MemoryBenchArtifact["answers"][number];
  readonly judgement: MemoryBenchArtifact["judgements"][number];
}

export interface MemoryBenchScoreRow {
  readonly category: string;
  readonly questions: number;
  readonly scored: number;
  readonly scoreMean: number | null;
  readonly f1Mean: number | null;
  readonly bleu1Mean: number | null;
  readonly retrievalRecallMean: number | null;
  readonly hopHitsMean: number | null;
  readonly contextCharsMean: number | null;
  readonly retrievalLatency: MemoryBenchLatency;
  readonly totalLatency: MemoryBenchLatency;
}

const scoredQuestions = (artifacts: ReadonlyArray<MemoryBenchArtifact>) =>
  Array.flatMap(artifacts, (artifact) => {
    const judgements = HashMap.fromIterable(
      Array.map(artifact.judgements, (judgement) => [judgement.questionId, judgement] as const),
    );

    return Array.filterMap(artifact.answers, (answer) =>
      Option.map(HashMap.get(judgements, answer.questionId), (judgement) => ({
        answer,
        judgement,
      })),
    );
  });

const scoreRow = (
  category: string,
  questions: ReadonlyArray<MemoryBenchScoredQuestion>,
): MemoryBenchScoreRow => {
  const judgements = Array.map(questions, (question) => question.judgement);

  return {
    category,
    questions: questions.length,
    scored: judgements.length,
    scoreMean: memoryBenchMeanScore(judgements),
    f1Mean: meanOfDefined(Array.map(questions, (question) => question.judgement.f1)),
    bleu1Mean: meanOfDefined(Array.map(questions, (question) => question.judgement.bleu1)),
    retrievalRecallMean: meanOfDefined(
      Array.map(questions, (question) => question.judgement.retrievalRecall),
    ),
    hopHitsMean: mean(Array.map(questions, (question) => question.answer.retrieval.hopHits)),
    contextCharsMean: mean(Array.map(questions, (question) => question.answer.contextChars)),
    retrievalLatency: latencyOf(Array.map(questions, (question) => question.answer.retrievalMs)),
    totalLatency: latencyOf(Array.map(questions, (question) => question.answer.totalMs)),
  };
};

export const distinctOf = <A>(values: ReadonlyArray<A>, read: (value: A) => string) =>
  Array.sort(Array.dedupe(Array.map(values, read)), Order.string);

const memoryBenchOwnerSide = (
  evidenceSpeakers: ReadonlyArray<string>,
): MemoryBenchOwnerSide | null => {
  if (Array.isEmptyReadonlyArray(evidenceSpeakers)) return null;
  if (Array.every(evidenceSpeakers, (speaker) => speaker === LOCOMO_OWNER_HANDLE)) return "owner";

  return Array.some(evidenceSpeakers, (speaker) => speaker === LOCOMO_OWNER_HANDLE)
    ? "mixed"
    : "other";
};

export interface MemoryBenchOwnerSplit {
  readonly side: MemoryBenchOwnerSide;
  readonly overall: MemoryBenchScoreRow;
  readonly categories: ReadonlyArray<MemoryBenchScoreRow>;
}

const categoryRows = (questions: ReadonlyArray<MemoryBenchScoredQuestion>) =>
  pipe(
    Record.toEntries(Array.groupBy(questions, (question) => question.answer.category)),
    Array.sort(Order.mapInput(Order.string, ([category]: readonly [string, unknown]) => category)),
    Array.map(([category, grouped]) => scoreRow(category, grouped)),
  );

const ownerSplit = (
  questions: ReadonlyArray<MemoryBenchScoredQuestion>,
): ReadonlyArray<MemoryBenchOwnerSplit> =>
  Array.filterMap(MEMORY_BENCH_OWNER_SIDES, (side) =>
    pipe(
      Array.filter(
        questions,
        (question) => memoryBenchOwnerSide(question.answer.evidenceSpeakers) === side,
      ),
      Option.liftPredicate(Array.isNonEmptyReadonlyArray),
      Option.map((selected) => ({
        side,
        overall: scoreRow(OVERALL_ROW, selected),
        categories: categoryRows(selected),
      })),
    ),
  );

const cueRetrieval = (questions: ReadonlyArray<MemoryBenchScoredQuestion>) => {
  const cued = Array.filter(
    questions,
    (question) => question.answer.addedSessionRetrieved !== null,
  );
  const retrieved = Array.filter(
    cued,
    (question) => question.answer.addedSessionRetrieved === true,
  );

  return {
    cueQuestions: cued.length,
    cueRetrievedRate: Array.isEmptyReadonlyArray(cued) ? null : retrieved.length / cued.length,
  };
};

export interface MemoryBenchBenchmarkReport {
  readonly benchmark: MemoryBenchmark;
  readonly cases: number;
  readonly tiers: ReadonlyArray<string>;
  readonly routes: ReadonlyArray<string>;
  readonly answerModels: ReadonlyArray<string>;
  readonly judgeModels: ReadonlyArray<string>;
  readonly retrievalModes: ReadonlyArray<string>;
  readonly promptVersions: ReadonlyArray<string>;
  readonly overall: MemoryBenchScoreRow;
  readonly categories: ReadonlyArray<MemoryBenchScoreRow>;
  readonly ownerSplit: ReadonlyArray<MemoryBenchOwnerSplit>;
  readonly cueQuestions: number;
  readonly cueRetrievedRate: number | null;
  readonly ingestion: {
    readonly sessionsIngested: number;
    readonly windows: number;
    readonly extractionCalls: number;
    readonly cacheHits: number;
    readonly memoriesWritten: number;
    readonly usage: ReturnType<typeof combineMemoryEvalUsage>;
  };
  readonly costUsd: number;
  readonly unpricedCases: number;
  readonly published: ReadonlyArray<MemoryBenchPublishedResult>;
}

const benchmarkReport = (
  benchmark: MemoryBenchmark,
  artifacts: ReadonlyArray<MemoryBenchArtifact>,
): MemoryBenchBenchmarkReport => {
  const questions = scoredQuestions(artifacts);

  return {
    ...cueRetrieval(questions),
    benchmark,
    cases: artifacts.length,
    tiers: distinctOf(artifacts, (artifact) => artifact.tier),
    routes: distinctOf(artifacts, (artifact) => artifact.route),
    answerModels: distinctOf(artifacts, (artifact) => artifact.answerModel),
    judgeModels: distinctOf(artifacts, (artifact) => artifact.judgeModel),
    retrievalModes: distinctOf(artifacts, (artifact) => artifact.retrievalMode),
    promptVersions: distinctOf(artifacts, (artifact) => artifact.promptVersion),
    overall: scoreRow(OVERALL_ROW, questions),
    categories: categoryRows(questions),
    ownerSplit: benchmark === "locomo" ? ownerSplit(questions) : [],
    ingestion: {
      sessionsIngested: sumOf(artifacts, (artifact) => artifact.ingest.sessionsIngested),
      windows: sumOf(artifacts, (artifact) => artifact.ingest.windows),
      extractionCalls: sumOf(artifacts, (artifact) => artifact.ingest.extractionCalls),
      cacheHits: sumOf(artifacts, (artifact) => artifact.ingest.cacheHits),
      memoriesWritten: sumOf(artifacts, (artifact) => artifact.ingest.memoriesWritten),
      usage: combineMemoryEvalUsage(Array.map(artifacts, (artifact) => artifact.ingest.usage)),
    },
    costUsd: sumOf(artifacts, (artifact) => artifact.costUsd ?? 0),
    unpricedCases: Array.filter(artifacts, (artifact) => artifact.costUsd === null).length,
    published: memoryBenchPublished(benchmark),
  };
};

export interface MemoryBenchReportOptions {
  readonly artifacts: ReadonlyArray<MemoryBenchArtifact>;
  readonly benchmark: MemoryBenchmark | null;
  readonly outDir: string;
}

export const memoryBenchReport = ({ artifacts, benchmark, outDir }: MemoryBenchReportOptions) => {
  const selected =
    benchmark === null
      ? artifacts
      : Array.filter(artifacts, (artifact) => artifact.benchmark === benchmark);

  return {
    mode: "bench-report" as const,
    outDir,
    cases: selected.length,
    scoringTarget: MEMORY_BENCH_SCORING_TARGET_NOTE,
    deviations: MEMORY_BENCH_DEVIATIONS,
    benchmarks: Array.filterMap(MEMORY_BENCHMARKS, (name) =>
      pipe(
        Array.filter(selected, (artifact) => artifact.benchmark === name),
        Option.liftPredicate(Array.isNonEmptyReadonlyArray),
        Option.map((forBenchmark) => benchmarkReport(name, forBenchmark)),
      ),
    ),
  };
};

export type MemoryBenchReport = ReturnType<typeof memoryBenchReport>;

const score = (value: number | null) => (value === null ? "-" : value.toFixed(3));

const rounded = (value: number | null) => (value === null ? "-" : Math.round(value).toString());

const row = (entry: MemoryBenchScoreRow) => [
  entry.category,
  entry.questions.toString(),
  entry.scored.toString(),
  score(entry.scoreMean),
  score(entry.f1Mean),
  score(entry.bleu1Mean),
  score(entry.retrievalRecallMean),
  score(entry.hopHitsMean),
  rounded(entry.contextCharsMean),
  rounded(entry.retrievalLatency.p50Ms),
  rounded(entry.retrievalLatency.p95Ms),
  rounded(entry.totalLatency.p50Ms),
  rounded(entry.totalLatency.p95Ms),
];

const publishedLines = (published: MemoryBenchPublishedResult) => {
  const scores = Array.match(published.scores, {
    onEmpty: () => "no published figure",
    onNonEmpty: (values) =>
      Array.join(
        Array.map(values, (value) => `${value.label} ${value.score}`),
        ", ",
      ),
  });

  return [
    `- ${published.system}, ${published.source}${published.comparable ? "" : " (not comparable)"}: ${scores}`,
    `  protocol: ${published.protocol}`,
    ...(published.note === null ? [] : [`  note: ${published.note}`]),
  ];
};

const markdownTable = (header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>) =>
  Array.map(
    [header, Array.map(header, () => "---"), ...rows],
    (cells) => `| ${Array.join(cells, " | ")} |`,
  );

const sideRow = (side: MemoryBenchOwnerSide, entry: MemoryBenchScoreRow) =>
  row({ ...entry, category: `${side} ${entry.category}` });

const ownerSplitLines = (split: ReadonlyArray<MemoryBenchOwnerSplit>) =>
  Array.isEmptyReadonlyArray(split)
    ? Array.empty<string>()
    : [
        "owner-side split by evidence speaker, a diagnostic beside the table above rather than the comparison basis, with its own n and scored denominators and with questions that carry no evidence speaker left out:",
        ...markdownTable(
          HEADER,
          Array.flatMap(split, (entry) => [
            ...Array.map(entry.categories, (category) => sideRow(entry.side, category)),
            sideRow(entry.side, entry.overall),
          ]),
        ),
      ];

const cueRetrievalLine = (report: MemoryBenchBenchmarkReport) =>
  report.cueQuestions === 0
    ? Array.empty<string>()
    : [
        `cue retrieval: ${report.cueRetrievedRate === null ? "-" : report.cueRetrievedRate.toFixed(3)} over ${report.cueQuestions} questions whose case adds sessions on top of a shared base`,
      ];

const benchmarkTable = (report: MemoryBenchBenchmarkReport) =>
  [
    `\n### ${report.benchmark}`,
    `cases ${report.cases}, tier ${Array.join(report.tiers, "/")}, route ${Array.join(report.routes, "/")}, retrieval ${Array.join(report.retrievalModes, "/")}, answers ${Array.join(report.answerModels, "/")}, judge ${Array.join(report.judgeModels, "/")}`,
    ...markdownTable(HEADER, [...Array.map(report.categories, row), row(report.overall)]),
    ...ownerSplitLines(report.ownerSplit),
    ...cueRetrievalLine(report),
    `ingestion: ${report.ingestion.extractionCalls} calls, ${report.ingestion.cacheHits} cache hits, ${report.ingestion.sessionsIngested} sessions, ${report.ingestion.windows} windows, ${report.ingestion.memoriesWritten} memories, ${rounded(report.ingestion.usage.inputTokens)} in / ${rounded(report.ingestion.usage.outputTokens)} out tokens, ${report.ingestion.usage.costUsd === null ? "unpriced" : `${report.ingestion.usage.costUsd.toFixed(4)} USD`}`,
    `run cost: ${report.costUsd.toFixed(4)} USD${report.unpricedCases === 0 ? "" : `, ${report.unpricedCases} cases reported no cost`}`,
    "published:",
    ...Array.flatMap(report.published, publishedLines),
  ].join("\n");

export const renderMemoryBenchReportTables = (report: MemoryBenchReport) =>
  Effect.forEach(report.benchmarks, (entry) => Console.error(benchmarkTable(entry)), {
    discard: true,
  }).pipe(
    Effect.andThen(
      Console.error(
        `\nscoring target: ${report.scoringTarget}\n\ndeviations from the published protocols:\n${Array.join(
          Array.map(report.deviations, (deviation) => `- ${deviation}`),
          "\n",
        )}`,
      ),
    ),
  );
