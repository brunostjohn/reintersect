import type { DraftCircle, EscalationCandidate } from "@reintersect/chat-import/grouping";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { CHAT_IMPORT_GROUPING_ESCALATION_BATCH_SIZE } from "#chatImport/grouping/config";
import { classifyWithLlm } from "#chatImport/grouping/escalationLlm";

interface GenerateObjectCall {
  readonly model: string;
  readonly prompt: string;
  readonly reasoningEffort: unknown;
  readonly providerOrder: unknown;
  readonly allowFallbacks: unknown;
}

const llm = vi.hoisted(() => ({
  calls: [] as Array<GenerateObjectCall>,
  failWhenPromptHas: null as string | null,
  circle: "k1",
}));

vi.mock("#ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    generateObject: (request: GenerateObjectCall) =>
      EffectRuntime.suspend(() => {
        llm.calls.push(request);

        if (llm.failWhenPromptHas !== null && request.prompt.includes(llm.failWhenPromptHas)) {
          return EffectRuntime.fail({ _tag: "MalformedOutput", message: "Expected answers" });
        }

        return EffectRuntime.succeed({
          value: {
            answers: [
              { handle: "c1", circle: llm.circle, kind: "team", confident: true, important: true },
            ],
          },
          usage: {},
          costUsd: 0.001,
        });
      }),
  };
});

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
);

const CIRCLES: ReadonlyArray<DraftCircle> = [
  {
    key: "k1",
    name: "Payments",
    emoji: "💳",
    description: "Billing and payments work",
    kind: "team",
    communityIds: [],
  },
];

const candidate = (index: number): EscalationCandidate => ({
  index,
  sourceChannelId: `C${index}`,
  name: `billing-${index}`,
  topic: "",
  purpose: "",
  memberCount: 4,
  candidateCircleKeys: ["k1"],
});

const classify = (count: number) =>
  classifyWithLlm({
    providerLabel: "Slack",
    workspaceName: "Acme",
    circles: CIRCLES,
    candidates: Array.makeBy(count, candidate),
    model: "openai/gpt-oss-120b",
    providerOrder: ["cerebras"],
    allowFallbacks: false,
    reasoningEffort: "low",
  });

beforeEach(() => {
  llm.calls.length = 0;
  llm.failWhenPromptHas = null;
  llm.circle = "k1";
});

describe("classifyWithLlm", () => {
  it.effect("sends every batch to the pinned provider with the configured reasoning", () =>
    Effect.gen(function* () {
      const result = yield* classify(CHAT_IMPORT_GROUPING_ESCALATION_BATCH_SIZE + 1);

      expect(llm.calls).toHaveLength(2);
      Array.forEach(llm.calls, (call) =>
        expect(call).toMatchObject({
          model: "openai/gpt-oss-120b",
          providerOrder: ["cerebras"],
          allowFallbacks: false,
          reasoningEffort: "low",
        }),
      );
      expect(result.costUsd).toBeCloseTo(0.002);
      expect(result.answers).toHaveLength(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps minimal reasoning and open routing when nothing is configured", () =>
    Effect.gen(function* () {
      yield* classifyWithLlm({
        providerLabel: "Slack",
        workspaceName: "Acme",
        circles: CIRCLES,
        candidates: [candidate(1)],
        model: "google/gemini-3.5-flash-lite",
      });

      expect(llm.calls[0]).toMatchObject({ reasoningEffort: "minimal", providerOrder: undefined });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the answered batches and leaves the failed ones unanswered", () =>
    Effect.gen(function* () {
      llm.failWhenPromptHas = `billing-${CHAT_IMPORT_GROUPING_ESCALATION_BATCH_SIZE}`;

      const result = yield* classify(CHAT_IMPORT_GROUPING_ESCALATION_BATCH_SIZE + 1);

      expect(llm.calls).toHaveLength(2);
      expect(result).toEqual({
        answers: [expect.objectContaining({ sourceChannelId: "C0", circleKey: Option.some("k1") })],
        costUsd: 0.001,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a channel unanswered when the model names no listed circle", () =>
    Effect.gen(function* () {
      llm.circle = "none";

      const result = yield* classify(1);

      expect(result).toEqual({ answers: [], costUsd: 0.001 });
    }).pipe(Effect.provide(testLayer)),
  );
});
