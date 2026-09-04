import type {
  DecisionCompositionModelOutput,
  DecisionConversation,
  DecisionExtractionWire,
  DecisionObjectReference,
} from "@reintersect/decisions";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  DecisionCompositionContext,
  decodeDecisionExtraction,
  prepareDecisionComposition,
  prepareDecisionConversation,
} from "@reintersect/decisions";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { attemptDecisionComposition } from "./compositionGeneration";

const modelMocks = vi.hoisted(() => ({
  composition: "invalid" as "invalid" | "quantitative" | "reference-repair",
  contexts: [] as unknown[],
  repairCalls: 0,
  validationErrors: [] as string[],
}));

interface SelectedCompositionOptions {
  readonly decisionId: string;
  readonly referenceId: string;
  readonly repair: boolean;
}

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
        refs: ["evidence-missing", "evidence-missing"],
      },
      { type: "member" as const, memberId: "member-missing" },
    ],
    context: [],
  } satisfies DecisionCompositionModelOutput;
  const quantitativeComposition = (decisionId: string) =>
    ({
      title: "Hold replica lag at 30 ms",
      summary: [
        {
          type: "text" as const,
          text: "Replica lag will be held at 30 ms.",
          refs: [decisionId],
        },
      ],
      context: [],
    }) satisfies DecisionCompositionModelOutput;
  const referenceComposition = (decisionId: string, referenceId: string) =>
    ({
      title: "Use the launch plan",
      summary: [
        { type: "text" as const, text: "Use ", refs: [decisionId] },
        { type: "reference" as const, referenceId },
        { type: "text" as const, text: ".", refs: [decisionId] },
      ],
      context: [],
    }) satisfies DecisionCompositionModelOutput;
  const selectedComposition = (options: SelectedCompositionOptions) => {
    if (modelMocks.composition === "invalid") return invalidComposition;
    if (modelMocks.composition === "quantitative") {
      return quantitativeComposition(options.decisionId);
    }

    return referenceComposition(options.decisionId, options.repair ? options.referenceId : "m1");
  };

  return {
    composeDecision: EffectRuntime.gen(function* () {
      const context = yield* CompositionContext;

      modelMocks.contexts.push(context);
      return {
        model: "test-composition-model",
        promptVersion: "test-prompt",
        reasoningEffort: "medium" as const,
        usage,
        composition: selectedComposition({
          decisionId: context.projection.governingDecision.id,
          referenceId: context.projection.references[0]?.referenceId ?? "missing-reference",
          repair: false,
        }),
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
          composition: selectedComposition({
            decisionId: context.projection.governingDecision.id,
            referenceId: context.projection.references[0]?.referenceId ?? "missing-reference",
            repair: true,
          }),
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

const reference = {
  referenceId: "circle-record",
  kind: "circle",
  label: "Launch",
  emoji: "🚀",
  contextLabel: null,
  description: null,
} satisfies DecisionObjectReference;

const referenceConversation = {
  ...conversation,
  references: [reference],
  messages: [
    {
      ...conversation.messages[0],
      content: [
        ...conversation.messages[0].content,
        { type: "text" as const, text: " Use " },
        { type: "reference" as const, kind: "circle" as const, referenceId: reference.referenceId },
        { type: "text" as const, text: "." },
      ],
    },
  ],
} satisfies DecisionConversation;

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
          "summary[0].refs[0]: Unknown reference",
          "summary[0].refs[1]: Unknown reference",
          "summary[1].memberId: Unknown reference",
        ].join("\n"),
      ]);
      if (result.status !== "invalid") throw new Error("Expected invalid composition");

      expect(result.initialError._tag).toBe("DecisionValidationError");
      expect(result.initialError.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 0, "refs", 0],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 0, "refs", 1],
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

  it.effect("reuses the sealed reference registry across initial output and repair", () =>
    Effect.gen(function* () {
      modelMocks.composition = "reference-repair";
      modelMocks.contexts.length = 0;
      modelMocks.repairCalls = 0;
      modelMocks.validationErrors.length = 0;
      const extraction = yield* decodeDecisionExtraction(referenceConversation, extractionWire);
      if (extraction.outcome === "insufficient") throw new Error("Expected a decision");
      const preparedConversation = yield* prepareDecisionConversation(referenceConversation);
      const prepared = prepareDecisionComposition(extraction, preparedConversation);
      const layer = Layer.mergeAll(
        Layer.succeed(DecisionCompositionContext, prepared),
        OpenRouterStub,
        AiObservabilityDisabled,
      );

      const result = yield* attemptDecisionComposition.pipe(Effect.provide(layer));

      expect(result.status).toBe("completed");
      expect(modelMocks.repairCalls).toBe(1);
      expect(modelMocks.contexts).toEqual([prepared, prepared]);
      expect(modelMocks.validationErrors).toEqual(["summary[1].referenceId: Unknown reference"]);
      if (result.status !== "completed") throw new Error("Expected a completed composition");
      expect(result.composition.summary[1]).toEqual({
        type: "reference",
        kind: "circle",
        referenceId: "circle-record",
      });
      expect(prepared.handles.entries().filter((entry) => entry.kind === "reference")).toHaveLength(
        1,
      );
    }),
  );
});
