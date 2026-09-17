import type { MemoryBenchQuestion } from "#evals/memory/bench/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import {
  judgeLocomo,
  locomoAbstains,
  locomoBleu1,
  locomoF1Score,
  locomoMultiAnswerF1,
  normalizeLocomoAnswer,
} from "#evals/memory/bench/judges/locomo";

interface RecordedObjectCall {
  readonly model: string;
  readonly prompt: string;
}

const BenchAiStubs = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const withBenchAi =
  (entries: ReadonlyArray<readonly [string, string]>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provide(BenchAiStubs),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries))),
    );

const objectMocks = vi.hoisted(() => ({
  calls: [] as RecordedObjectCall[],
  value: { label: "CORRECT" } as unknown,
}));

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    generateObject: ({ model, prompt }: RecordedObjectCall) =>
      EffectRuntime.suspend(() => {
        objectMocks.calls.push({ model, prompt });

        return EffectRuntime.succeed({
          costUsd: 0.002,
          usage: { inputTokens: 900, outputTokens: 12, totalTokens: 912 },
          value: objectMocks.value,
        });
      }),
  };
});

const benchQuestion = (overrides: Partial<MemoryBenchQuestion>): MemoryBenchQuestion => ({
  answers: ["7 May 2023"],
  category: "temporal",
  evidence: { sessionIds: [], turnIds: [] },
  extra: {},
  id: "question-1",
  question: "When did Caroline fly to Hawaii?",
  questionDate: null,
  rubric: null,
  ...overrides,
});

const withJudgeModel = withBenchAi([["AI_MEMORY_JUDGE_MODEL", "anthropic/claude-sonnet-5"]]);

describe("normalizeLocomoAnswer", () => {
  it("lowercases, drops punctuation and articles, and fixes whitespace", () => {
    expect(normalizeLocomoAnswer("The Shell Necklace, and a hat!")).toBe("shell necklace hat");
  });
});

describe("locomoF1Score", () => {
  it("scores an identical answer as one", () => {
    expect(locomoF1Score({ groundTruth: "7 May 2023", prediction: "7 May 2023" })).toBe(1);
  });

  it("scores a prediction missing one token as 0.8", () => {
    expect(locomoF1Score({ groundTruth: "7 May 2023", prediction: "May 2023" })).toBeCloseTo(
      0.8,
      10,
    );
  });

  it("scores a disjoint prediction as zero", () => {
    expect(locomoF1Score({ groundTruth: "7 May 2023", prediction: "last winter" })).toBe(0);
  });
});

describe("locomoMultiAnswerF1", () => {
  it("credits both sub-answers whatever their order", () => {
    expect(
      locomoMultiAnswerF1({ groundTruth: "hiking, pottery", prediction: "pottery, hiking" }),
    ).toBe(1);
  });

  it("halves the score when only one sub-answer is produced", () => {
    expect(locomoMultiAnswerF1({ groundTruth: "hiking, pottery", prediction: "hiking" })).toBe(0.5);
  });

  it("splits on semicolons as well as commas", () => {
    expect(
      locomoMultiAnswerF1({ groundTruth: "hiking; pottery", prediction: "pottery; hiking" }),
    ).toBe(1);
  });
});

describe("locomoBleu1", () => {
  it("scores an identical answer as one", () => {
    expect(locomoBleu1({ groundTruth: "7 May 2023", prediction: "7 May 2023" })).toBe(1);
  });

  it("applies the brevity penalty to a shorter prediction", () => {
    expect(locomoBleu1({ groundTruth: "7 May 2023", prediction: "May 2023" })).toBeCloseTo(
      Math.exp(1 - 3 / 2),
      10,
    );
  });

  it("clips repeated unigrams to the reference count", () => {
    expect(locomoBleu1({ groundTruth: "pottery class", prediction: "pottery pottery" })).toBe(0.5);
  });
});

describe("locomoAbstains", () => {
  it("accepts either reference phrase", () => {
    expect(locomoAbstains("No information available.")).toBe(true);
    expect(locomoAbstains("That was not mentioned in the conversation.")).toBe(true);
    expect(locomoAbstains("She flew on 7 May 2023.")).toBe(false);
  });
});

describe("judgeLocomo", () => {
  it.effect("scores an adversarial question from the phrase rule without a judge call", () =>
    Effect.gen(function* () {
      objectMocks.calls.length = 0;

      const judgement = yield* judgeLocomo({
        benchmark: "locomo",
        answer: "No information available",
        question: benchQuestion({ answers: [], category: "adversarial" }),
        retrievalRecall: null,
      });

      expect(objectMocks.calls).toHaveLength(0);
      expect(judgement).toMatchObject({
        bleu1: null,
        f1: null,
        label: "CORRECT",
        questionId: "question-1",
        score: 1,
      });
      expect(judgement.usage.calls).toBe(0);
    }).pipe(withJudgeModel),
  );

  it.effect("labels a generous match CORRECT and keeps the lexical scores", () =>
    Effect.gen(function* () {
      objectMocks.calls.length = 0;
      objectMocks.value = { label: "CORRECT" };

      const judgement = yield* judgeLocomo({
        benchmark: "locomo",
        answer: "May 2023",
        question: benchQuestion({}),
        retrievalRecall: 0.5,
      });
      const [call] = objectMocks.calls;

      expect(call?.model).toBe("anthropic/claude-sonnet-5");
      expect(call?.prompt).toContain("Gold answer: 7 May 2023");
      expect(call?.prompt).toContain("Generated answer: May 2023");
      expect(judgement.score).toBe(1);
      expect(judgement.label).toBe("CORRECT");
      expect(judgement.f1).toBeCloseTo(0.8, 10);
      expect(judgement.retrievalRecall).toBe(0.5);
      expect(judgement.usage).toMatchObject({ calls: 1, costUsd: 0.002, inputTokens: 900 });
    }).pipe(withJudgeModel),
  );

  it.effect("scores a WRONG label as zero", () =>
    Effect.gen(function* () {
      objectMocks.calls.length = 0;
      objectMocks.value = { label: "WRONG" };

      const judgement = yield* judgeLocomo({
        benchmark: "locomo",
        answer: "last winter",
        question: benchQuestion({}),
        retrievalRecall: null,
      });

      expect(judgement.score).toBe(0);
      expect(judgement.label).toBe("WRONG");
    }).pipe(withJudgeModel),
  );

  it.effect("fails by name when the judge model is not pinned", () =>
    Effect.gen(function* () {
      objectMocks.value = { label: "CORRECT" };

      const error = yield* Effect.flip(
        judgeLocomo({
          answer: "May 2023",
          benchmark: "locomo",
          question: benchQuestion({}),
          retrievalRecall: null,
        }),
      );

      expect(String(error)).toContain("AI_MEMORY_JUDGE_MODEL");
    }).pipe(withBenchAi([])),
  );
});
