import type { MemoryEvaluation } from "#evals/memory/extraction/assertions";
import type { GradedMemoryJudge } from "#evals/memory/extraction/gradedCorpus";
import type { MemoryJudgeScore } from "#evals/memory/judge/gold";
import type { MemoryEvalCallRecord } from "#evals/memory/pipeline/evaluate";
import type { MemorySubscriptionFallbackReason } from "#memory/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { summarizeMemoryExtractionResults } from "#evals/memory/extraction/corpus";
import { summarizeMemoryJudgeResults } from "#evals/memory/extraction/gradedCorpus";
import { makeMemoryEvalHalt } from "#evals/memory/runs/halt";
import { evaluateMemoryFixtureRuns, summarizeMemoryCorpusRuns } from "#evals/memory/runs/multiRun";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";

const RunStubs = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const corpusStub = vi.hoisted(() => ({
  routeKinds: [] as ReadonlyArray<string | undefined>,
  haltOnFirstCall: false,
  results: [] as ReadonlyArray<unknown>,
}));

vi.mock("#evals/memory/extraction/corpus", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#evals/memory/extraction/corpus")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    evaluateMemoryExtractionFixtures: ({
      halt,
      route,
    }: {
      readonly halt?: { readonly signal: (reason: unknown) => Effect.Effect<void> };
      readonly route?: { readonly kind: string };
    }) =>
      EffectRuntime.gen(function* () {
        corpusStub.routeKinds = [...corpusStub.routeKinds, route?.kind];

        if (corpusStub.haltOnFirstCall && corpusStub.routeKinds.length === 1) {
          yield* halt?.signal({
            kind: "usage_limit",
            provider: "AnthropicClaudeCode",
            message: "the five-hour window is exhausted",
            resetsAt: null,
          }) ?? EffectRuntime.void;
        }

        return {
          concurrency: 1,
          summary: actual.summarizeMemoryExtractionResults([]),
          results: corpusStub.results,
        };
      }),
  };
});

const EVALUATION: MemoryEvaluation = {
  passed: 1,
  total: 1,
  score: 1,
  criticalPassed: 1,
  criticalTotal: 1,
  fixturePassed: true,
  scorers: [],
};

interface CompletedResultOptions {
  readonly fixture: string;
  readonly durations: ReadonlyArray<number>;
  readonly fallbackReason?: MemorySubscriptionFallbackReason;
}

const completedResult = ({ fixture, durations, fallbackReason }: CompletedResultOptions) => {
  const calls: ReadonlyArray<MemoryEvalCallRecord> = durations.map((durationMs, index) => ({
    call: index === 0 ? "initial" : "repair",
    route: fallbackReason === undefined ? "subscription" : "openrouter",
    provider: fallbackReason === undefined ? "AnthropicClaudeCode" : "OpenRouter",
    model: "claude-opus-5",
    durationMs,
    fallbackReason: fallbackReason ?? null,
    usage: MEMORY_EVAL_ZERO_USAGE,
  }));

  return {
    fixture,
    critical: true,
    status: "completed" as const,
    elapsedMs: 1000,
    model: "claude-opus-5",
    promptVersion: EXTRACTION_PROMPT_VERSION,
    reasoningEffort: "low",
    repairAttempted: durations.length > 1,
    usage: MEMORY_EVAL_ZERO_USAGE,
    evaluation: EVALUATION,
    wire: { memories: [], clarifications: [] },
    produced: [],
    dropped: { secret: 0, invalid: 0, duplicate: 0, blockedByForget: 0 },
    issues: [],
    route: "subscription" as const,
    provider: "AnthropicClaudeCode" as const,
    routeIntegrity: fallbackReason === undefined ? ("native" as const) : ("fallback" as const),
    modelDurationMs: durations.reduce((total, value) => total + value, 0),
    calls,
  };
};

const judgeScore = (f1: number): MemoryJudgeScore => ({
  requiredGold: 1,
  producedCount: 1,
  equivalent: 1,
  partial: 0,
  missing: 0,
  matchedProduced: 1,
  acceptableExtras: 0,
  noiseExtras: 0,
  wrongExtras: 0,
  recall: f1,
  precision: f1,
  f1,
});

const scoredJudge = (f1: number): GradedMemoryJudge => ({
  status: "scored",
  judgeModel: "anthropic/claude-sonnet-5",
  judgePromptVersion: "1",
  judgeReasoningEffort: "low",
  judgeAttempts: 1,
  judgeUnaccountedUsageCalls: 0,
  judgeUsage: MEMORY_EVAL_ZERO_USAGE,
  verdicts: { matches: [], extras: [] },
  score: judgeScore(f1),
});

interface CorpusRunOptions {
  readonly run: number;
  readonly judgedF1: number;
  readonly results: ReadonlyArray<ReturnType<typeof completedResult>>;
}

const corpusRun = ({ run, judgedF1, results }: CorpusRunOptions) => ({
  run,
  concurrency: 4,
  summary: {
    ...summarizeMemoryExtractionResults(results),
    judge: summarizeMemoryJudgeResults({ fixtures: [], judges: [scoredJudge(judgedF1)] }),
  },
  results: results.map((result) => ({ ...result, judge: scoredJudge(judgedF1) })),
});

const aggregate = () =>
  summarizeMemoryCorpusRuns({
    fixtures: [],
    runs: [
      corpusRun({
        run: 1,
        judgedF1: 0.9,
        results: [completedResult({ fixture: "01-a", durations: [100, 300] })],
      }),
      corpusRun({
        run: 2,
        judgedF1: 0.7,
        results: [
          completedResult({
            fixture: "01-a",
            durations: [200],
            fallbackReason: "usage_limit",
          }),
        ],
      }),
      corpusRun({
        run: 3,
        judgedF1: 0.8,
        results: [completedResult({ fixture: "01-a", durations: [400] })],
      }),
    ],
  });

describe("summarizeMemoryCorpusRuns", () => {
  it("reports the judged F1 mean, worst run and spread", () => {
    const { summary } = aggregate();

    expect(summary.meanJudgedF1).toBeCloseTo(0.8, 10);
    expect(summary.worstRunJudgedF1).toBeCloseTo(0.7, 10);
    expect(summary.judgedF1Spread).toBeCloseTo(0.2, 10);
    expect(summary.meanJudgedRecall).toBeCloseTo(0.8, 10);
  });

  it("counts fallbacks and usage limit failures across every run", () => {
    const { summary } = aggregate();

    expect(summary.fallbacks).toBe(1);
    expect(summary.usageLimitFailures).toBe(1);
  });

  it("carries the route identity and the resolved concurrency of the first run", () => {
    const runs = aggregate();

    expect(runs.extractionRoute).toBe("subscription");
    expect(runs.extractionProvider).toBe("AnthropicClaudeCode");
    expect(runs.extractionModel).toBe("claude-opus-5");
    expect(runs.concurrency).toBe(4);
  });

  it("averages the run latency means and keeps the worst run p95", () => {
    const { latency } = aggregate().summary;

    expect(latency.meanMs).toBeCloseTo((200 + 200 + 400) / 3, 10);
    expect(latency.p95Ms).toBe(400);
  });
});

describe("evaluateMemoryFixtureRuns", () => {
  it.effect("threads the requested route into every run", () =>
    Effect.gen(function* () {
      corpusStub.routeKinds = [];
      corpusStub.haltOnFirstCall = false;
      corpusStub.results = [];

      const runs = yield* evaluateMemoryFixtureRuns({
        fixtures: [],
        runs: 3,
        route: { kind: "openrouter", model: "openai/gpt-5.6-luna" },
      });

      expect(corpusStub.routeKinds).toEqual(["openrouter", "openrouter", "openrouter"]);
      expect(runs.runCount).toBe(3);
    }).pipe(Effect.provide(RunStubs)),
  );

  it.effect("stops starting new runs once the leg halts", () =>
    Effect.gen(function* () {
      corpusStub.routeKinds = [];
      corpusStub.haltOnFirstCall = true;
      corpusStub.results = [];

      const halt = yield* makeMemoryEvalHalt();
      const runs = yield* evaluateMemoryFixtureRuns({ fixtures: [], runs: 3, halt });

      expect(corpusStub.routeKinds).toHaveLength(1);
      expect(runs.runCount).toBe(1);
    }).pipe(Effect.provide(RunStubs)),
  );

  it.effect("returns the numbered results of every completed run", () =>
    Effect.gen(function* () {
      corpusStub.routeKinds = [];
      corpusStub.haltOnFirstCall = false;
      corpusStub.results = [completedResult({ fixture: "01-a", durations: [100] })];

      const runs = yield* evaluateMemoryFixtureRuns({ fixtures: [], runs: 2 });

      expect(runs.runs.map((completed) => completed.run)).toStrictEqual([1, 2]);
      expect(runs.runs[0]?.results).toMatchObject([{ fixture: "01-a", status: "completed" }]);
    }).pipe(Effect.provide(RunStubs)),
  );
});
