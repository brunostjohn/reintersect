import type { MemoryBenchQuestion } from "#evals/memory/bench/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { judgeLocomoPlus } from "#evals/memory/bench/judges/locomoPlus";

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
  value: { label: "correct", reason: "the reply keeps the promise" } as unknown,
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
          costUsd: null,
          usage: { inputTokens: 400, outputTokens: 20, totalTokens: 420 },
          value: objectMocks.value,
        });
      }),
  };
});

const CUE_EVIDENCE =
  "Melanie: I gave up coffee after six, it wrecks my sleep.\nCaroline: Noted, tea from now on.";

const QUESTION: MemoryBenchQuestion = {
  answers: [],
  category: "Cognitive",
  evidence: { sessionIds: ["session-4"], turnIds: ["session-4:2"] },
  extra: {},
  id: "question-1",
  question: "Fancy an espresso before the film tonight?",
  questionDate: null,
  rubric: null,
};

const withJudgeModel = withBenchAi([["AI_MEMORY_JUDGE_MODEL", "anthropic/claude-sonnet-5"]]);

describe("judgeLocomoPlus", () => {
  it.effect("puts the cue dialogue in front of the memory awareness judge", () =>
    Effect.gen(function* () {
      objectMocks.calls.length = 0;
      objectMocks.value = { label: "correct", reason: "the reply avoids coffee" };

      const judgement = yield* judgeLocomoPlus({
        answer: "Let's make it a mint tea, coffee this late keeps me up.",
        evidence: CUE_EVIDENCE,
        question: QUESTION,
        retrievalRecall: 1,
      });
      const [call] = objectMocks.calls;

      expect(call?.model).toBe("anthropic/claude-sonnet-5");
      expect(call?.prompt).toContain("Memory Awareness Judge");
      expect(call?.prompt).toContain(CUE_EVIDENCE);
      expect(call?.prompt).toContain("Let's make it a mint tea");
      expect(judgement).toMatchObject({ label: "correct", questionId: "question-1", score: 1 });
      expect(judgement.usage.calls).toBe(1);
    }).pipe(withJudgeModel),
  );

  it.effect("scores a reply with no link to the cue as zero", () =>
    Effect.gen(function* () {
      objectMocks.calls.length = 0;
      objectMocks.value = { label: "wrong", reason: "the reply ignores the cue" };

      const judgement = yield* judgeLocomoPlus({
        answer: "Sure, double espresso for me.",
        evidence: CUE_EVIDENCE,
        question: QUESTION,
        retrievalRecall: 0,
      });

      expect(judgement.score).toBe(0);
      expect(judgement.label).toBe("wrong");
    }).pipe(withJudgeModel),
  );
});
