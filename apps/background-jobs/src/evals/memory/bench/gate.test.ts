import type { MemoryBenchGateThreshold } from "#evals/memory/bench/gate";
import type { MemoryBenchArtifact } from "#evals/memory/bench/runArtifact";
import type { MemoryBenchmark } from "#evals/memory/bench/types";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Cause, Effect, Exit, Option } from "effect";
import {
  MEM0_PAPER_MULTI_HOP,
  MEM0_PAPER_OPEN_DOMAIN,
  MEM0_PAPER_SINGLE_HOP,
  MEM0_PAPER_TEMPORAL,
  MEMORY_BENCH_GATE_MIN_SCORED,
  MEMORY_BENCH_GATE_TOLERANCE_POINTS,
  MemoryBenchGateFailedError,
  memoryBenchGate,
} from "#evals/memory/bench/gate";
import { MEMORY_BENCH_STOP_FILE } from "#evals/memory/bench/runArtifact";

const PERCENT = 100;

const OWNER_SPEAKERS = ["m1"];

const OTHER_SPEAKERS = ["m2"];

const usage = {
  calls: 1,
  costUsd: 0.1,
  inputTokens: 100,
  outputTokens: 20,
  totalTokens: 120,
  reasoningTokens: null,
  cachedInputTokens: null,
};

const OVER_THRESHOLD = 1e-9;

const atThreshold = (published: number) =>
  (published - MEMORY_BENCH_GATE_TOLERANCE_POINTS) / PERCENT + OVER_THRESHOLD;

interface QuestionFixture {
  readonly addedSessionRetrieved?: boolean | null;
  readonly category: string;
  readonly evidenceSpeakers?: ReadonlyArray<string>;
  readonly label?: string;
  readonly retrievalRecall?: number | null;
  readonly score: number;
}

interface ArtifactFixture {
  readonly answerModel?: string;
  readonly benchmark: MemoryBenchmark;
  readonly caseId: string;
  readonly extractionModel?: string;
  readonly judgeModel?: string;
  readonly promptVersion?: string;
  readonly questions: ReadonlyArray<QuestionFixture>;
  readonly retrievalMode?: "hybrid" | "keyword";
  readonly route?: string;
}

const artifactOf = ({
  answerModel = "openai/gpt-5.6-luna",
  benchmark,
  caseId,
  extractionModel = "openai/gpt-5.6-luna",
  judgeModel = "anthropic/claude-sonnet-5",
  promptVersion = "2026-09-15.1",
  questions,
  retrievalMode = "hybrid",
  route = "openrouter",
}: ArtifactFixture): MemoryBenchArtifact => ({
  benchmark,
  caseId,
  baseCaseId: null,
  tier: "standard",
  route,
  concurrency: 4,
  costUsd: 1,
  retrievalMode,
  answerModel,
  judgeModel,
  promptVersion,
  ingest: {
    caseId,
    sessionsIngested: 3,
    windows: 4,
    extractionCalls: 2,
    cacheHits: 1,
    memoriesWritten: 7,
    usage,
    route: "openrouter",
    model: extractionModel,
  },
  answers: Array.map(questions, (question, index) => ({
    questionId: `${caseId}-q${index}`,
    category: question.category,
    answer: "an answer",
    retrieved: [],
    retrieval: { hops: 0, hopHits: 0 },
    evidenceSpeakers: question.evidenceSpeakers ?? OWNER_SPEAKERS,
    addedSessionRetrieved: question.addedSessionRetrieved ?? null,
    contextChars: 100,
    retrievalMs: 10,
    totalMs: 100,
    usage,
  })),
  judgements: Array.map(questions, (question, index) => ({
    questionId: `${caseId}-q${index}`,
    score: question.score,
    label: question.label ?? "CORRECT",
    f1: null,
    bleu1: null,
    retrievalRecall: question.retrievalRecall ?? 0.8,
    usage,
  })),
  startedAt: "2026-09-15T00:00:00.000Z",
  finishedAt: "2026-09-15T00:10:00.000Z",
  writtenAt: "2026-09-15T00:10:01.000Z",
});

const QUESTIONS_PER_CATEGORY = 4;

const CUE_QUESTION_COUNT = 12;

const CUE_MISSES = 2;

const thinLocomoQuestions: ReadonlyArray<QuestionFixture> = [
  { category: "single-hop", score: atThreshold(MEM0_PAPER_SINGLE_HOP) },
  { category: "multi-hop", score: atThreshold(MEM0_PAPER_MULTI_HOP) },
  { category: "open-domain", score: atThreshold(MEM0_PAPER_OPEN_DOMAIN) },
  { category: "temporal", score: atThreshold(MEM0_PAPER_TEMPORAL) },
];

const passingLocomoQuestions: ReadonlyArray<QuestionFixture> = Array.flatMap(
  thinLocomoQuestions,
  (question) => Array.makeBy(QUESTIONS_PER_CATEGORY, () => question),
);

const OTHER_QUESTIONS_PER_CATEGORY = 3;

interface SplitFixture {
  readonly otherRecall: number;
  readonly otherScore: number;
  readonly ownerRecall: number;
  readonly ownerScore: number;
}

const splitLocomoQuestions = ({
  otherRecall,
  otherScore,
  ownerRecall,
  ownerScore,
}: SplitFixture): ReadonlyArray<QuestionFixture> =>
  Array.flatMap(thinLocomoQuestions, (question) => [
    { ...question, retrievalRecall: ownerRecall, score: ownerScore },
    ...Array.makeBy(OTHER_QUESTIONS_PER_CATEGORY, () => ({
      ...question,
      evidenceSpeakers: OTHER_SPEAKERS,
      retrievalRecall: otherRecall,
      score: otherScore,
    })),
  ]);

const locomoArtifactsOf = (questions: ReadonlyArray<QuestionFixture>) =>
  Array.map([1, 2, 3], (index) =>
    artifactOf({ benchmark: "locomo", caseId: `locomo-${index}`, questions }),
  );

const thresholdOf = (exit: Exit.Exit<unknown, unknown>, name: string) =>
  Exit.isSuccess(exit)
    ? Array.findFirst(
        (exit.value as { thresholds: ReadonlyArray<MemoryBenchGateThreshold> }).thresholds,
        (entry) => entry.name === name,
      )
    : Option.none<MemoryBenchGateThreshold>();

const passingLocomoPlus = artifactOf({
  benchmark: "locomo-plus",
  caseId: "locomo-plus-0",
  questions: Array.makeBy(CUE_QUESTION_COUNT, (index) => ({
    addedSessionRetrieved: index >= CUE_MISSES,
    category: "cognitive",
    score: index >= CUE_MISSES ? 1 : 0,
  })),
});

const passingArtifacts = [
  artifactOf({ benchmark: "locomo", caseId: "locomo-1", questions: passingLocomoQuestions }),
  artifactOf({ benchmark: "locomo", caseId: "locomo-2", questions: passingLocomoQuestions }),
  artifactOf({ benchmark: "locomo", caseId: "locomo-3", questions: passingLocomoQuestions }),
  passingLocomoPlus,
];

interface GateRunOptions {
  readonly artifacts: ReadonlyArray<MemoryBenchArtifact>;
  readonly cases?: number;
  readonly stopped?: ReadonlyArray<MemoryBenchmark>;
}

const runGate = ({ artifacts, cases, stopped = [] }: GateRunOptions) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const outDir = yield* fileSystem.makeTempDirectoryScoped();

    yield* Effect.forEach(
      artifacts,
      (artifact) =>
        fileSystem
          .makeDirectory(`${outDir}/${artifact.benchmark}`, { recursive: true })
          .pipe(
            Effect.andThen(
              fileSystem.writeFileString(
                `${outDir}/${artifact.benchmark}/${artifact.caseId}.json`,
                JSON.stringify(artifact),
              ),
            ),
          ),
      { discard: true },
    );
    yield* Effect.forEach(
      stopped,
      (benchmark) =>
        fileSystem
          .makeDirectory(`${outDir}/${benchmark}`, { recursive: true })
          .pipe(
            Effect.andThen(
              fileSystem.writeFileString(
                `${outDir}/${benchmark}/${MEMORY_BENCH_STOP_FILE}`,
                JSON.stringify({ kind: "cost_cap" }),
              ),
            ),
          ),
      { discard: true },
    );

    return yield* memoryBenchGate({ cases, outDir }).pipe(Effect.exit);
  }).pipe(Effect.scoped, Effect.provide(BunContext.layer));

const failures = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit)
    ? Option.match(Cause.failureOption(exit.cause), {
        onNone: () => Array.empty<string>(),
        onSome: (error) =>
          error instanceof MemoryBenchGateFailedError ? error.failures : Array.empty<string>(),
      })
    : Array.empty<string>();

const failedOn = (exit: Exit.Exit<unknown, unknown>, fragment: string) =>
  Array.some(failures(exit), (failure) => failure.includes(fragment));

describe("memoryBenchGate", () => {
  it.effect("passes an artifact set that sits on every threshold", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({ artifacts: passingArtifacts });

      expect(Exit.isSuccess(exit)).toBe(true);
    }),
  );

  it.effect("names the cases it scored and every threshold it measured", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({ artifacts: passingArtifacts });
      const gate = Exit.isSuccess(exit) ? exit.value : null;

      expect(gate).toMatchObject({ mode: "bench-gate", passed: true, cases: 3 });
      expect((gate as { caseIds: ReadonlyArray<string> }).caseIds).toStrictEqual([
        "locomo-plus/locomo-plus-0",
        "locomo/locomo-1",
        "locomo/locomo-2",
        "locomo/locomo-3",
      ]);
      expect(
        Array.map(
          (gate as { thresholds: ReadonlyArray<{ name: string }> }).thresholds,
          (threshold) => threshold.name,
        ),
      ).toStrictEqual([
        "locomo single-hop",
        "locomo multi-hop",
        "locomo open-domain",
        "locomo temporal",
        "locomo retrieval recall",
        "locomo-plus cue retrieval",
      ]);
    }),
  );

  it.effect("fails when too few LoCoMo conversations were scored", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({
        artifacts: [passingArtifacts[0], passingArtifacts[1], passingLocomoPlus],
      });

      expect(failedOn(exit, "needs 3 LoCoMo artifacts")).toBe(true);
    }),
  );

  it.effect("fails when no LoCoMo-Plus artifact is present", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({
        artifacts: [passingArtifacts[0], passingArtifacts[1], passingArtifacts[2]],
      });

      expect(failedOn(exit, "LoCoMo-Plus artifact")).toBe(true);
    }),
  );

  it.effect("fails when a benchmark stopped before it finished", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({ artifacts: passingArtifacts, stopped: ["locomo"] });

      expect(failedOn(exit, "stopped before it finished")).toBe(true);
    }),
  );

  it.effect("fails when the artifacts disagree on the retrieval mode", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({
        artifacts: [
          artifactOf({
            benchmark: "locomo",
            caseId: "locomo-1",
            questions: passingLocomoQuestions,
            retrievalMode: "keyword",
          }),
          passingArtifacts[1],
          passingArtifacts[2],
          passingLocomoPlus,
        ],
      });

      expect(failedOn(exit, "disagree on the retrieval mode")).toBe(true);
    }),
  );

  it.effect("fails when the artifacts disagree on the prompt version, answer or judge model", () =>
    Effect.gen(function* () {
      const promptVersions = yield* runGate({
        artifacts: [
          artifactOf({
            benchmark: "locomo",
            caseId: "locomo-1",
            promptVersion: "2026-01-01.1",
            questions: passingLocomoQuestions,
          }),
          passingArtifacts[1],
          passingArtifacts[2],
          passingLocomoPlus,
        ],
      });
      const answerModels = yield* runGate({
        artifacts: [
          artifactOf({
            answerModel: "openai/gpt-5.6-terra",
            benchmark: "locomo",
            caseId: "locomo-1",
            questions: passingLocomoQuestions,
          }),
          passingArtifacts[1],
          passingArtifacts[2],
          passingLocomoPlus,
        ],
      });
      const judgeModels = yield* runGate({
        artifacts: [
          artifactOf({
            benchmark: "locomo",
            caseId: "locomo-1",
            judgeModel: "openai/gpt-5.6-luna",
            questions: passingLocomoQuestions,
          }),
          passingArtifacts[1],
          passingArtifacts[2],
          passingLocomoPlus,
        ],
      });

      expect(failedOn(promptVersions, "disagree on the prompt version")).toBe(true);
      expect(failedOn(answerModels, "disagree on the answer model")).toBe(true);
      expect(failedOn(judgeModels, "disagree on the judge model")).toBe(true);
    }),
  );

  it.effect("fails when the artifacts disagree on the extraction route or model", () =>
    Effect.gen(function* () {
      const routes = yield* runGate({
        artifacts: [
          artifactOf({
            benchmark: "locomo",
            caseId: "locomo-1",
            questions: passingLocomoQuestions,
            route: "subscription:AnthropicClaudeCode:claude-opus-5:low",
          }),
          passingArtifacts[1],
          passingArtifacts[2],
          passingLocomoPlus,
        ],
      });
      const extractionModels = yield* runGate({
        artifacts: [
          artifactOf({
            benchmark: "locomo",
            caseId: "locomo-1",
            extractionModel: "openai/gpt-5.6-terra",
            questions: passingLocomoQuestions,
          }),
          passingArtifacts[1],
          passingArtifacts[2],
          passingLocomoPlus,
        ],
      });

      expect(failedOn(routes, "disagree on the extraction route")).toBe(true);
      expect(failedOn(extractionModels, "disagree on the extraction model")).toBe(true);
    }),
  );

  it.effect("fails each category that sits below the published figure", () =>
    Effect.gen(function* () {
      const below = Array.map(passingLocomoQuestions, (question) => ({
        ...question,
        score: question.score - 0.01,
      }));
      const exit = yield* runGate({
        artifacts: [...locomoArtifactsOf(below), passingLocomoPlus],
      });

      expect(failedOn(exit, "locomo single-hop")).toBe(true);
      expect(failedOn(exit, "locomo multi-hop")).toBe(true);
      expect(failedOn(exit, "locomo open-domain")).toBe(true);
      expect(failedOn(exit, "locomo temporal")).toBe(true);
    }),
  );

  it.effect("fails when retrieval recall over every question is below the floor", () =>
    Effect.gen(function* () {
      const thin = Array.map(passingLocomoQuestions, (question) => ({
        ...question,
        retrievalRecall: 0.5,
      }));
      const exit = yield* runGate({
        artifacts: [...locomoArtifactsOf(thin), passingLocomoPlus],
      });

      expect(failedOn(exit, "locomo retrieval recall")).toBe(true);
    }),
  );

  it.effect("passes on the full question set while the owner side sits below every bar", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({
        artifacts: [
          ...locomoArtifactsOf(
            splitLocomoQuestions({
              otherRecall: 0.9,
              otherScore: 1,
              ownerRecall: 0.5,
              ownerScore: 0,
            }),
          ),
          passingLocomoPlus,
        ],
      });

      expect(Exit.isSuccess(exit)).toBe(true);

      const recall = Option.getOrThrow(thresholdOf(exit, "locomo retrieval recall"));

      expect(recall.measured).toBeCloseTo(0.8, 10);
      expect(recall).toMatchObject({ denominator: 48, passed: true });
      expect(Option.getOrThrow(thresholdOf(exit, "locomo single-hop"))).toMatchObject({
        passed: true,
      });
    }),
  );

  it.effect("fails on the full question set while the owner side clears every bar", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({
        artifacts: [
          ...locomoArtifactsOf(
            splitLocomoQuestions({
              otherRecall: 0.2,
              otherScore: 0,
              ownerRecall: 0.9,
              ownerScore: 1,
            }),
          ),
          passingLocomoPlus,
        ],
      });

      expect(failedOn(exit, "locomo single-hop")).toBe(true);
      expect(failedOn(exit, "locomo multi-hop")).toBe(true);
      expect(failedOn(exit, "locomo open-domain")).toBe(true);
      expect(failedOn(exit, "locomo temporal")).toBe(true);
      expect(failedOn(exit, "locomo retrieval recall")).toBe(true);
    }),
  );

  it.effect("fails when LoCoMo-Plus cue retrieval is below the floor", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({
        artifacts: [
          passingArtifacts[0],
          passingArtifacts[1],
          passingArtifacts[2],
          artifactOf({
            benchmark: "locomo-plus",
            caseId: "locomo-plus-0",
            questions: Array.makeBy(CUE_QUESTION_COUNT, (index) => ({
              addedSessionRetrieved: index % 2 === 0,
              category: "cognitive",
              score: 1,
            })),
          }),
        ],
      });

      expect(failedOn(exit, "cue retrieval")).toBe(true);
    }),
  );

  it.effect("fails a gated cell that scored fewer questions than the minimum denominator", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({
        artifacts: [
          artifactOf({ benchmark: "locomo", caseId: "locomo-1", questions: thinLocomoQuestions }),
          artifactOf({ benchmark: "locomo", caseId: "locomo-2", questions: thinLocomoQuestions }),
          artifactOf({ benchmark: "locomo", caseId: "locomo-3", questions: thinLocomoQuestions }),
          passingLocomoPlus,
        ],
      });

      expect(
        failedOn(exit, `over 3 scored questions, below the ${MEMORY_BENCH_GATE_MIN_SCORED}`),
      ).toBe(true);
    }),
  );

  it.effect("reads the integrity of the LoCoMo and LoCoMo-Plus artifacts only", () =>
    Effect.gen(function* () {
      const exit = yield* runGate({
        artifacts: [
          ...passingArtifacts,
          artifactOf({
            answerModel: "openai/gpt-5.6-terra",
            benchmark: "workplace",
            caseId: "workplace-0",
            promptVersion: "2026-01-01.1",
            questions: [{ category: "rubric", score: 1 }],
          }),
        ],
      });

      expect(Exit.isSuccess(exit)).toBe(true);
    }),
  );

  it.effect("scores the first cases LoCoMo artifacts in file order", () =>
    Effect.gen(function* () {
      const below = Array.map(passingLocomoQuestions, (question) => ({ ...question, score: 0 }));
      const exit = yield* runGate({
        artifacts: [
          ...passingArtifacts,
          artifactOf({ benchmark: "locomo", caseId: "locomo-4", questions: below }),
        ],
      });
      const gate = Exit.isSuccess(exit) ? exit.value : null;

      expect(gate).toMatchObject({ passed: true });
      expect((gate as { caseIds: ReadonlyArray<string> }).caseIds).toStrictEqual([
        "locomo-plus/locomo-plus-0",
        "locomo/locomo-1",
        "locomo/locomo-2",
        "locomo/locomo-3",
      ]);
    }),
  );

  it.effect("scores every question whatever its evidence speaker", () =>
    Effect.gen(function* () {
      const other = Array.map(passingLocomoQuestions, (question) => ({
        ...question,
        evidenceSpeakers: OTHER_SPEAKERS,
      }));
      const exit = yield* runGate({
        artifacts: [...locomoArtifactsOf(other), passingLocomoPlus],
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(Option.getOrThrow(thresholdOf(exit, "locomo single-hop"))).toMatchObject({
        passed: true,
      });
    }),
  );
});
