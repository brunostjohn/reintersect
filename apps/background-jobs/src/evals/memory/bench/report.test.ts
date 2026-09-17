import type { MemoryBenchArtifact } from "#evals/memory/bench/runArtifact";
import type { MemoryBenchmark } from "#evals/memory/bench/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  type MemoryBenchScoreRow,
  memoryBenchMeanScore,
  memoryBenchReport,
} from "#evals/memory/bench/report";

interface QuestionFixture {
  readonly addedSessionRetrieved?: boolean | null;
  readonly bleu1?: number | null;
  readonly category: string;
  readonly evidenceSpeakers?: ReadonlyArray<string>;
  readonly f1?: number | null;
  readonly label?: string;
  readonly retrievalMs?: number;
  readonly retrievalRecall?: number | null;
  readonly score: number;
  readonly totalMs?: number;
}

const usage = (costUsd: number | null) => ({
  calls: 1,
  costUsd,
  inputTokens: 100,
  outputTokens: 20,
  totalTokens: 120,
  reasoningTokens: null,
  cachedInputTokens: null,
});

interface ArtifactFixture {
  readonly benchmark: MemoryBenchmark;
  readonly caseId: string;
  readonly costUsd?: number | null;
  readonly questions: ReadonlyArray<QuestionFixture>;
}

const artifactOf = ({
  benchmark,
  caseId,
  costUsd = 1.5,
  questions,
}: ArtifactFixture): MemoryBenchArtifact => ({
  benchmark,
  caseId,
  baseCaseId: null,
  tier: "smoke",
  route: "openrouter",
  concurrency: 4,
  costUsd,
  retrievalMode: "keyword",
  answerModel: "openai/gpt-5.6-luna",
  judgeModel: "anthropic/claude-sonnet-5",
  promptVersion: "2026-09-15.1",
  ingest: {
    caseId,
    sessionsIngested: 3,
    windows: 4,
    extractionCalls: 2,
    cacheHits: 1,
    memoriesWritten: 7,
    usage: usage(0.5),
    route: "openrouter",
    model: "openai/gpt-5.6-luna",
  },
  answers: Array.map(questions, (question, index) => ({
    questionId: `${caseId}-q${index}`,
    category: question.category,
    answer: "an answer",
    retrieved: [],
    retrieval: { hops: 0, hopHits: 0 },
    evidenceSpeakers: question.evidenceSpeakers ?? [],
    addedSessionRetrieved: question.addedSessionRetrieved ?? null,
    contextChars: 100 * (index + 1),
    retrievalMs: question.retrievalMs ?? 10 * (index + 1),
    totalMs: question.totalMs ?? 100 * (index + 1),
    usage: usage(0.25),
  })),
  judgements: Array.map(questions, (question, index) => ({
    questionId: `${caseId}-q${index}`,
    score: question.score,
    label: question.label ?? "CORRECT",
    f1: question.f1 ?? null,
    bleu1: question.bleu1 ?? null,
    retrievalRecall: question.retrievalRecall ?? null,
    usage: usage(0.25),
  })),
  startedAt: "2026-09-15T00:00:00.000Z",
  finishedAt: "2026-09-15T00:10:00.000Z",
  writtenAt: "2026-09-15T00:10:01.000Z",
});

const reportOf = (
  artifacts: ReadonlyArray<MemoryBenchArtifact>,
  benchmark: MemoryBenchmark | null = null,
) => memoryBenchReport({ artifacts, benchmark, outDir: "out" });

const rowOf = (rows: ReadonlyArray<MemoryBenchScoreRow>, category: string) =>
  Option.getOrThrow(Array.findFirst(rows, (row) => row.category === category));

describe("memoryBenchReport", () => {
  it("reports one row per category and an overall row per benchmark", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "locomo",
        caseId: "locomo-1",
        questions: [
          { category: "single-hop", score: 1, f1: 0.8, bleu1: 0.6, retrievalRecall: 1 },
          { category: "single-hop", score: 0, f1: 0.2, bleu1: 0.2, retrievalRecall: 0.5 },
          { category: "adversarial", score: 1, label: "CORRECT" },
        ],
      }),
    ]);
    const locomo = Option.getOrThrow(Array.head(report.benchmarks));

    expect(locomo.benchmark).toBe("locomo");
    expect(locomo.cases).toBe(1);
    expect(Array.map(locomo.categories, (row) => row.category)).toStrictEqual([
      "adversarial",
      "single-hop",
    ]);
    expect(rowOf(locomo.categories, "single-hop")).toMatchObject({
      questions: 2,
      scored: 2,
      scoreMean: 0.5,
      f1Mean: 0.5,
      bleu1Mean: 0.4,
      retrievalRecallMean: 0.75,
      contextCharsMean: 150,
    });
    expect(locomo.overall.questions).toBe(3);
    expect(locomo.overall.scoreMean).toBeCloseTo(2 / 3, 10);
  });

  it("scores every judged question of a case", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "workplace",
        caseId: "workplace-1",
        questions: [
          { category: "summarization", score: 1, label: "CORRECT" },
          { category: "summarization", score: 0, label: "WRONG" },
        ],
      }),
    ]);
    const workplace = Option.getOrThrow(Array.head(report.benchmarks));

    expect(rowOf(workplace.categories, "summarization")).toMatchObject({
      questions: 2,
      scored: 2,
      scoreMean: 0.5,
    });
    expect(workplace.overall.scoreMean).toBe(0.5);
  });

  it("computes nearest-rank p50 and p95 for retrieval and total latency", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "workplace",
        caseId: "workplace-1",
        questions: Array.map([10, 20, 30, 40], (millis) => ({
          category: "multi-session",
          score: 1,
          retrievalMs: millis,
          totalMs: millis * 10,
        })),
      }),
    ]);
    const workplace = Option.getOrThrow(Array.head(report.benchmarks));

    expect(workplace.overall.retrievalLatency).toStrictEqual({ p50Ms: 20, p95Ms: 40 });
    expect(workplace.overall.totalLatency).toStrictEqual({ p50Ms: 200, p95Ms: 400 });
  });

  it("sums ingestion counters, usage and cost across the cases of a benchmark", () => {
    const report = reportOf([
      artifactOf({ benchmark: "locomo", caseId: "locomo-1", questions: [] }),
      artifactOf({ benchmark: "locomo", caseId: "locomo-2", costUsd: null, questions: [] }),
    ]);
    const locomo = Option.getOrThrow(Array.head(report.benchmarks));

    expect(locomo.ingestion).toMatchObject({
      sessionsIngested: 6,
      windows: 8,
      extractionCalls: 4,
      cacheHits: 2,
      memoriesWritten: 14,
    });
    expect(locomo.ingestion.usage.costUsd).toBe(1);
    expect(locomo.costUsd).toBe(1.5);
    expect(locomo.unpricedCases).toBe(1);
  });

  it("carries the published comparison, its protocol and the scoring target note", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "locomo",
        caseId: "locomo-1",
        questions: [{ category: "single-hop", score: 1 }],
      }),
    ]);
    const locomo = Option.getOrThrow(Array.head(report.benchmarks));

    expect(Array.map(locomo.published, (published) => published.source)).toStrictEqual([
      "mem0 paper, arXiv 2504.19413",
      "mem0 research page, 2026",
    ]);
    expect(Array.every(locomo.published, (published) => published.protocol.length > 0)).toBe(true);
    expect(report.scoringTarget).toContain("2605.24060");
    expect(report.deviations.length).toBeGreaterThan(0);
  });

  it("leaves LoCoMo-Plus without a published figure", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "locomo-plus",
        caseId: "locomo-plus-0",
        questions: [{ category: "cognitive", score: 1, label: "correct" }],
      }),
    ]);
    const locomoPlus = Option.getOrThrow(
      Array.findFirst(report.benchmarks, (entry) => entry.benchmark === "locomo-plus"),
    );

    expect(Array.every(locomoPlus.published, (published) => published.comparable)).toBe(false);
    expect(Array.every(locomoPlus.published, (published) => published.scores.length === 0)).toBe(
      true,
    );
  });

  it("scores every category over all questions and splits LoCoMo by evidence speaker beside it", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "locomo",
        caseId: "locomo-1",
        questions: [
          { category: "single-hop", evidenceSpeakers: ["m1"], score: 1, retrievalRecall: 0.8 },
          { category: "single-hop", evidenceSpeakers: ["m1"], score: 0, retrievalRecall: 0.6 },
          { category: "multi-hop", evidenceSpeakers: ["m1", "m2"], score: 1 },
          { category: "multi-hop", evidenceSpeakers: ["m2"], score: 0 },
          { category: "temporal", evidenceSpeakers: [], score: 1 },
        ],
      }),
    ]);
    const locomo = Option.getOrThrow(Array.head(report.benchmarks));
    const sideOf = (side: string) =>
      Option.getOrThrow(Array.findFirst(locomo.ownerSplit, (entry) => entry.side === side));

    expect(Array.map(locomo.ownerSplit, (entry) => entry.side)).toStrictEqual([
      "owner",
      "mixed",
      "other",
    ]);
    expect(sideOf("owner").overall).toMatchObject({
      questions: 2,
      scored: 2,
      scoreMean: 0.5,
      retrievalRecallMean: 0.7,
    });
    expect(Array.map(sideOf("owner").categories, (row) => row.category)).toStrictEqual([
      "single-hop",
    ]);
    expect(sideOf("mixed").overall.questions).toBe(1);
    expect(sideOf("other").overall.questions).toBe(1);
    expect(locomo.overall.questions).toBe(5);
    expect(rowOf(locomo.categories, "multi-hop")).toMatchObject({ questions: 2, scoreMean: 0.5 });
    expect(rowOf(locomo.categories, "temporal")).toMatchObject({ questions: 1, scoreMean: 1 });
  });

  it("leaves the owner split empty for a benchmark that is not LoCoMo", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "locomo-plus",
        caseId: "locomo-plus-0",
        questions: [{ category: "cognitive", evidenceSpeakers: ["m1"], score: 1 }],
      }),
    ]);

    expect(Option.getOrThrow(Array.head(report.benchmarks)).ownerSplit).toStrictEqual([]);
  });

  it("reports the cue retrieval rate over the questions whose case adds sessions", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "locomo-plus",
        caseId: "locomo-plus-0",
        questions: [
          { addedSessionRetrieved: true, category: "cognitive", score: 1 },
          { addedSessionRetrieved: false, category: "cognitive", score: 0 },
          { addedSessionRetrieved: true, category: "cognitive", score: 1 },
          { category: "cognitive", score: 1 },
        ],
      }),
    ]);
    const locomoPlus = Option.getOrThrow(Array.head(report.benchmarks));

    expect(locomoPlus.cueQuestions).toBe(3);
    expect(locomoPlus.cueRetrievedRate).toBeCloseTo(2 / 3, 10);
  });

  it("reports no cue retrieval rate when no case adds sessions", () => {
    const report = reportOf([
      artifactOf({
        benchmark: "locomo",
        caseId: "locomo-1",
        questions: [{ category: "single-hop", score: 1 }],
      }),
    ]);
    const locomo = Option.getOrThrow(Array.head(report.benchmarks));

    expect(locomo.cueQuestions).toBe(0);
    expect(locomo.cueRetrievedRate).toBeNull();
  });

  it("keeps only the selected benchmark when one is named", () => {
    const artifacts = [
      artifactOf({
        benchmark: "locomo",
        caseId: "locomo-1",
        questions: [{ category: "single-hop", score: 1 }],
      }),
      artifactOf({
        benchmark: "workplace",
        caseId: "workplace-1",
        questions: [{ category: "abstention", score: 1 }],
      }),
    ];

    expect(Array.map(reportOf(artifacts).benchmarks, (entry) => entry.benchmark)).toStrictEqual([
      "locomo",
      "workplace",
    ]);
    expect(
      Array.map(reportOf(artifacts, "workplace").benchmarks, (entry) => entry.benchmark),
    ).toStrictEqual(["workplace"]);
  });
});

describe("memoryBenchMeanScore", () => {
  it("returns null when a case carries no judgement", () => {
    expect(memoryBenchMeanScore([])).toBeNull();
  });

  it("means every judgement whatever its label", () => {
    expect(
      memoryBenchMeanScore([
        {
          questionId: "q1",
          score: 0,
          label: "WRONG",
          f1: null,
          bleu1: null,
          retrievalRecall: null,
          usage: usage(null),
        },
        {
          questionId: "q2",
          score: 1,
          label: "CORRECT",
          f1: null,
          bleu1: null,
          retrievalRecall: null,
          usage: usage(null),
        },
      ]),
    ).toBe(0.5);
  });
});
