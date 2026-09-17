import type {
  MemoryBenchPerson,
  MemoryBenchQuestion,
  MemoryBenchRetrievedMemory,
} from "#evals/memory/bench/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { answerMemoryBenchQuestion } from "#evals/memory/bench/answer";

interface RecordedTextCall {
  readonly model: string;
  readonly prompt: string;
  readonly reasoningEffort: string | undefined;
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

const textMocks = vi.hoisted(() => ({
  calls: [] as RecordedTextCall[],
  text: "  a shell necklace  ",
}));

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    generateText: ({ model, prompt, reasoningEffort }: RecordedTextCall) =>
      EffectRuntime.suspend(() => {
        textMocks.calls.push({ model, prompt, reasoningEffort });

        return EffectRuntime.succeed({
          content: [],
          text: textMocks.text,
          usage: { inputTokens: 120, outputTokens: 8, totalTokens: 128 },
        });
      }),
  };
});

const PEOPLE: ReadonlyArray<MemoryBenchPerson> = [
  { handle: "caroline", name: "Caroline", role: "person" },
  { handle: "melanie", name: "Melanie", role: "person" },
];

const RETRIEVED: ReadonlyArray<MemoryBenchRetrievedMemory> = [
  {
    kind: "fact",
    memoryId: "memory-1",
    sourceSessionIds: ["session-2"],
    sourceTurnIds: ["session-2:4"],
    text: "Caroline brought back a shell necklace from Hawaii",
  },
  {
    kind: "fact",
    memoryId: "memory-2",
    sourceSessionIds: ["session-9"],
    sourceTurnIds: ["session-9:1"],
    text: "Melanie is saving for a trip to Lisbon",
  },
];

const SESSION_DATES = { "session-2": new Date("2023-05-08T13:56:00Z") };

const benchQuestion = (overrides: Partial<MemoryBenchQuestion>): MemoryBenchQuestion => ({
  answers: ["a shell necklace"],
  category: "single-hop",
  evidence: { sessionIds: ["session-2"], turnIds: ["session-2:4"] },
  extra: {},
  id: "question-1",
  question: "What did Caroline bring back from Hawaii?",
  questionDate: null,
  rubric: null,
  ...overrides,
});

const withDefaultAnswerModel = withBenchAi([]);

describe("answerMemoryBenchQuestion", () => {
  it.effect("renders dated memories and the speakers into the LoCoMo prompt", () =>
    Effect.gen(function* () {
      textMocks.calls.length = 0;

      const result = yield* answerMemoryBenchQuestion({
        benchmark: "locomo",
        people: PEOPLE,
        question: benchQuestion({}),
        retrieved: RETRIEVED,
        sessionDates: SESSION_DATES,
      });
      const [call] = textMocks.calls;

      expect(textMocks.calls).toHaveLength(1);
      expect(call?.model).toBe("openai/gpt-5.6-luna");
      expect(call?.reasoningEffort).toBe("medium");
      expect(call?.prompt).toContain(
        "- [8 May 2023] Caroline brought back a shell necklace from Hawaii",
      );
      expect(call?.prompt).toContain("- Melanie is saving for a trip to Lisbon");
      expect(call?.prompt).toContain("Caroline and Melanie");
      expect(call?.prompt).toContain("less than 5-6 words");
      expect(call?.prompt).toContain("No information available");
      expect(call?.prompt).toContain("give that likely answer briefly rather than abstaining");
      expect(call?.prompt).toContain("What did Caroline bring back from Hawaii?");
      expect(result.answer).toBe("a shell necklace");
      expect(result.contextChars).toBe(
        "- [8 May 2023] Caroline brought back a shell necklace from Hawaii\n- Melanie is saving for a trip to Lisbon"
          .length,
      );
      expect(result.usage).toMatchObject({ calls: 1, costUsd: null, inputTokens: 120 });
    }).pipe(withDefaultAnswerModel),
  );

  it.effect("pins the configured answer model and reasoning effort", () =>
    Effect.gen(function* () {
      textMocks.calls.length = 0;

      yield* answerMemoryBenchQuestion({
        benchmark: "workplace",
        people: PEOPLE,
        question: benchQuestion({ questionDate: new Date("2023-06-01T00:00:00Z") }),
        retrieved: RETRIEVED,
      });
      const [call] = textMocks.calls;

      expect(call?.model).toBe("anthropic/claude-sonnet-5");
      expect(call?.reasoningEffort).toBe("medium");
      expect(call?.prompt).toContain("Today is 1 June 2023.");
      expect(call?.prompt).toContain("reply exactly: No information available");
      expect(call?.prompt).toContain("- Caroline brought back a shell necklace from Hawaii");
    }).pipe(
      withBenchAi([
        ["AI_MEMORY_BENCH_ANSWER_MODEL", "anthropic/claude-sonnet-5"],
        ["AI_MEMORY_BENCH_ANSWER_REASONING", "medium"],
      ]),
    ),
  );

  it.effect("asks for a conversational reply on LoCoMo-Plus", () =>
    Effect.gen(function* () {
      textMocks.calls.length = 0;

      yield* answerMemoryBenchQuestion({
        benchmark: "locomo-plus",
        people: PEOPLE,
        question: benchQuestion({ question: "Still up for the hike this weekend?" }),
        retrieved: RETRIEVED,
      });
      const [conversational] = textMocks.calls;

      expect(conversational?.prompt).toContain("# REPLY");
      expect(conversational?.prompt).toContain("Still up for the hike this weekend?");
      expect(conversational?.prompt).not.toContain("# ANSWER");
    }).pipe(withDefaultAnswerModel),
  );
});
