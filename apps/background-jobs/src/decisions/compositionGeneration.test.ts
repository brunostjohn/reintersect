import type {
  DecisionCompositionWire,
  DecisionConversation,
  DecisionExtractionWire,
} from "@reintersect/decisions";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  DecisionCompositionContext,
  decodeDecisionExtraction,
  prepareDecisionComposition,
} from "@reintersect/decisions";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { attemptDecisionComposition } from "./compositionGeneration";

const modelMocks = vi.hoisted(() => ({
  composition: "invalid" as "invalid" | "quantitative",
  contexts: [] as unknown[],
  repairCalls: 0,
  validationErrors: [] as string[],
}));

const OpenRouterStub = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
  Layer.provide(FetchHttpClient.layer),
);

vi.mock("#decisions/model", async () => {
  const { DecisionCompositionContext: CompositionContext } = await import("@reintersect/decisions");
  const { Effect: EffectRuntime } = await import("effect");
  const usage = {
    calls: 1,
    costUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    reasoningTokens: 0,
    cachedInputTokens: 0,
  };
  const invalidComposition = {
    title: "Prepare the composition context",
    summary: [
      {
        type: "text" as const,
        text: "The composition cites an unavailable source twice.",
        evidence: [
          { type: "evidence" as const, id: "evidence-missing" },
          { type: "evidence" as const, id: "evidence-missing" },
        ],
      },
      { type: "member" as const, memberId: "member-missing" },
    ],
    context: [],
  } satisfies DecisionCompositionWire;
  const quantitativeComposition = (decisionId: string) =>
    ({
      title: "Hold replica lag at 30 ms",
      summary: [
        {
          type: "text" as const,
          text: "Replica lag will be held at 30 ms.",
          evidence: [{ type: "decision" as const, id: decisionId }],
        },
      ],
      context: [],
    }) satisfies DecisionCompositionWire;
  const selectedComposition = (decisionId: string) =>
    modelMocks.composition === "invalid" ? invalidComposition : quantitativeComposition(decisionId);

  return {
    composeDecision: EffectRuntime.gen(function* () {
      const context = yield* CompositionContext;

      modelMocks.contexts.push(context);
      return {
        model: "test-composition-model",
        promptVersion: "test-prompt",
        reasoningEffort: "medium" as const,
        usage,
        composition: selectedComposition(context.extraction.decision.id),
      };
    }),
    repairDecisionComposition: EffectRuntime.fn("test.repairDecisionComposition")(
      function* (options: { readonly validationError: string }) {
        const context = yield* CompositionContext;

        modelMocks.repairCalls += 1;
        modelMocks.contexts.push(context);
        modelMocks.validationErrors.push(options.validationError);
        return {
          model: "test-composition-model",
          promptVersion: "test-prompt",
          reasoningEffort: "medium" as const,
          usage,
          composition: selectedComposition(context.extraction.decision.id),
        };
      },
    ),
  };
});

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-1",
  referenceTime: "2026-08-26T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Prepared composition context" }],
  members: [{ memberId: "member-1", displayName: "Mara" }],
  messages: [
    {
      messageId: "post-1",
      kind: "post",
      authorMemberId: "member-1",
      parentMessageId: null,
      createdAt: "2026-08-26T17:00:00.000Z",
      content: [{ type: "text", text: "Prepare the composition context." }],
    },
  ],
} satisfies DecisionConversation;

const extractionWire = {
  outcome: "decided",
  decision: {
    statement: "Prepare the composition context.",
    contributors: [{ memberId: "m1", kind: "proposed" }],
    sources: [{ messageId: "post-1", quote: null }],
    category: "process",
    impactDomains: [],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies DecisionExtractionWire;

describe("decision composition generation", () => {
  it.effect("reuses one prepared context and accumulates validation issues across repair", () =>
    Effect.gen(function* () {
      modelMocks.composition = "invalid";
      modelMocks.contexts.length = 0;
      modelMocks.repairCalls = 0;
      modelMocks.validationErrors.length = 0;
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") throw new Error("Expected a decision");
      const prepared = prepareDecisionComposition(extraction);
      const layer = Layer.mergeAll(
        Layer.succeed(DecisionCompositionContext, prepared),
        OpenRouterStub,
        AiObservabilityDisabled,
      );

      const result = yield* attemptDecisionComposition.pipe(Effect.provide(layer));

      expect(result.status).toBe("invalid");
      expect(modelMocks.contexts).toHaveLength(2);
      expect(modelMocks.contexts[0]).toBe(prepared);
      expect(modelMocks.contexts[1]).toBe(prepared);
      expect(modelMocks.contexts[0]).toBe(modelMocks.contexts[1]);
      expect(modelMocks.validationErrors).toEqual([
        [
          "summary[0].evidence[0]: Unknown reference",
          "summary[0].evidence[1]: Unknown reference",
          "summary[1].memberId: Unknown reference",
        ].join("\n"),
      ]);
      if (result.status !== "invalid") throw new Error("Expected invalid composition");

      expect(result.initialError._tag).toBe("DecisionValidationError");
      expect(result.initialError.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 0, "evidence", 0],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 0, "evidence", 1],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 1, "memberId"],
          message: "Unknown reference",
        },
      ]);
      expect(result.repair.error.issues).toEqual(result.initialError.issues);
    }),
  );

  it.effect("keeps quantitative contradictions out of validation and repair", () =>
    Effect.gen(function* () {
      modelMocks.composition = "quantitative";
      modelMocks.contexts.length = 0;
      modelMocks.repairCalls = 0;
      modelMocks.validationErrors.length = 0;
      const quantitativeConversation = {
        ...conversation,
        messages: [
          {
            ...conversation.messages[0],
            content: [{ type: "text" as const, text: "Hold replica lag at 15 ms." }],
          },
        ],
      };
      const quantitativeExtractionWire = {
        ...extractionWire,
        decision: {
          ...extractionWire.decision,
          statement: "Hold replica lag at 15 ms.",
        },
      };
      const extraction = yield* decodeDecisionExtraction(
        quantitativeConversation,
        quantitativeExtractionWire,
      );
      if (extraction.outcome === "insufficient") throw new Error("Expected a decision");
      const prepared = prepareDecisionComposition(extraction);
      const layer = Layer.mergeAll(
        Layer.succeed(DecisionCompositionContext, prepared),
        OpenRouterStub,
        AiObservabilityDisabled,
      );

      const result = yield* attemptDecisionComposition.pipe(Effect.provide(layer));

      expect(result.status).toBe("completed");
      expect(modelMocks.repairCalls).toBe(0);
      expect(modelMocks.validationErrors).toEqual([]);
    }),
  );
});
