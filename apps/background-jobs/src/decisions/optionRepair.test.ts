import type { DecisionConversation, DecisionExtractionWire } from "@reintersect/decisions";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { ConfigProvider, Effect, type Schema as EffectSchema, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { generateNormalizedDecision } from "./extractionGeneration";

const model = vi.hoisted(() => ({ response: vi.fn(), prompts: [] as string[] }));

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime, Schema } = await import("effect");

  return {
    REASONING_EFFORTS: ["none", "low", "medium", "high"],
    generateObject: <A, I, R>({
      schema,
      prompt,
    }: {
      schema: EffectSchema.Schema<A, I, R>;
      prompt: string;
    }) => {
      model.prompts.push(prompt);
      return Schema.decodeUnknown(schema)(model.response()).pipe(
        EffectRuntime.map((value) => ({
          value,
          usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
          costUsd: 0.01,
        })),
      );
    },
  };
});

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-1",
  referenceTime: "2026-09-28T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Release scope" }],
  members: [{ memberId: "member-1", displayName: "Mara" }],
  messages: [
    {
      messageId: "post-1",
      kind: "post",
      authorMemberId: "member-1",
      parentMessageId: null,
      createdAt: "2026-09-28T17:00:00.000Z",
      content: [
        {
          type: "text",
          text: "Ship alerts. Defer the dashboard because alerts cover the immediate need.",
        },
      ],
    },
  ],
} satisfies DecisionConversation;

const option = {
  id: "option-1",
  statement: "Build the dashboard.",
  contributors: [{ memberId: "m1", kind: "proposed" }],
  sources: [{ messageId: "post-1", quote: "Defer the dashboard" }],
  disposition: "deferred",
  reasonEvidenceIds: [],
  dispositionReason: "Alerts cover the immediate need.",
  dispositionSources: [{ messageId: "post-1", quote: "alerts cover the immediate need" }],
} as const;

const extraction = {
  outcome: "decided",
  decision: {
    statement: "Ship alerts.",
    contributors: [{ memberId: "m1", kind: "proposed" }],
    sources: [{ messageId: "post-1", quote: "Ship alerts." }],
    category: "product",
    impactDomains: ["operations"],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [option],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies DecisionExtractionWire;

const OpenRouterStub = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
  Layer.provide(FetchHttpClient.layer),
);
const testLayer = Layer.mergeAll(OpenRouterStub, AiObservabilityDisabled);

const mismatches = [
  {
    name: "sources without a reason",
    value: { ...option, dispositionReason: null },
    path: "dispositionReason",
  },
  {
    name: "a reason without sources",
    value: { ...option, dispositionSources: [] },
    path: "dispositionSources",
  },
];

describe("option metadata repair", () => {
  for (const mismatch of mismatches) {
    it.effect(`repairs ${mismatch.name} without losing the alternative`, () =>
      Effect.gen(function* () {
        model.prompts.length = 0;
        model.response
          .mockReset()
          .mockReturnValueOnce({ extraction: { ...extraction, options: [mismatch.value] } })
          .mockReturnValueOnce({ extraction });

        const result = yield* generateNormalizedDecision(conversation);

        expect(model.response).toHaveBeenCalledTimes(2);
        expect(model.prompts[1]).toContain(`options[0].${mismatch.path}`);
        expect(result.repair).not.toBeNull();
        expect(result.usage.calls).toBe(2);
        expect(result.usage.costUsd).toBe(0.02);
        if (result.extraction.outcome !== "decided") throw new Error("Expected a decision");

        expect(result.extraction.options).toEqual([
          {
            ...option,
            id: expect.any(String),
            contributors: [{ memberId: "member-1", kind: "proposed" }],
          },
        ]);
      }).pipe(
        Effect.provide(testLayer),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      ),
    );
  }

  it.effect("rejects metadata that remains inconsistent after the single repair", () =>
    Effect.gen(function* () {
      model.prompts.length = 0;
      model.response.mockReset().mockReturnValue({
        extraction: { ...extraction, options: [{ ...option, dispositionReason: null }] },
      });

      const error = yield* generateNormalizedDecision(conversation).pipe(Effect.flip);

      expect(model.response).toHaveBeenCalledTimes(2);
      expect(error).toMatchObject({
        _tag: "DecisionValidationError",
        issues: [expect.objectContaining({ path: ["options", 0, "dispositionReason"] })],
      });
    }).pipe(
      Effect.provide(testLayer),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );
});
