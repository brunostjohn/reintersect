import type { DecisionConversation, PreparedDecisionExtraction } from "@reintersect/decisions";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  DecisionExtractionContext,
  prepareDecisionConversation,
  prepareDecisionExtraction,
} from "@reintersect/decisions";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { attemptDecisionExtraction } from "./extractionGeneration";

const modelMocks = vi.hoisted(() => ({ contexts: [] as unknown[], repairs: [] as unknown[] }));
const OpenRouterStub = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
  Layer.provide(FetchHttpClient.layer),
);

vi.mock("#decisions/model", async () => {
  const { DecisionExtractionContext: ExtractionContext } = await import("@reintersect/decisions");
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
  const extraction = (memberId: string) => ({
    outcome: "decided" as const,
    decision: {
      statement: "Ship the prepared extraction context.",
      contributors: [{ memberId, kind: "proposed" as const }],
      sources: [{ messageId: "post-1", quote: null }],
      category: "process" as const,
      impactDomains: ["operations"],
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
  });

  return {
    extractDecision: EffectRuntime.gen(function* () {
      const context = yield* ExtractionContext;

      modelMocks.contexts.push(context);
      return {
        model: "test-extraction-model",
        promptVersion: "test-prompt",
        reasoningEffort: "medium" as const,
        usage,
        extraction: extraction("m9"),
      };
    }),
    repairDecisionExtraction: EffectRuntime.fn("test.repairDecisionExtraction")(function* (
      options: unknown,
    ) {
      const context = yield* ExtractionContext;

      modelMocks.contexts.push(context);
      modelMocks.repairs.push(options);
      return {
        model: "test-extraction-model",
        promptVersion: "test-prompt",
        reasoningEffort: "medium" as const,
        usage,
        extraction: extraction("m1"),
      };
    }),
  };
});

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-1",
  referenceTime: "2026-08-26T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Prepared extraction context" }],
  members: [{ memberId: "member-1", displayName: "Mara" }],
  messages: [
    {
      messageId: "post-1",
      kind: "post",
      authorMemberId: "member-1",
      parentMessageId: null,
      createdAt: "2026-08-26T17:00:00.000Z",
      content: [{ type: "text", text: "Ship the prepared extraction context." }],
    },
  ],
} satisfies DecisionConversation;

describe("decision extraction generation", () => {
  it.effect("uses one prepared context for the complete repair attempt", () =>
    Effect.gen(function* () {
      modelMocks.contexts.length = 0;
      modelMocks.repairs.length = 0;
      const preparedConversation = yield* prepareDecisionConversation(conversation);
      const prepared = prepareDecisionExtraction(preparedConversation);
      const resolve = vi.fn(prepared.handles.resolve);
      const context: PreparedDecisionExtraction = {
        ...prepared,
        handles: { ...prepared.handles, resolve },
      };
      const layer = Layer.mergeAll(
        Layer.succeed(DecisionExtractionContext, context),
        OpenRouterStub,
        AiObservabilityDisabled,
      );

      const result = yield* attemptDecisionExtraction.pipe(Effect.provide(layer));

      expect(result.status).toBe("completed");
      expect(result.repair).not.toBeNull();
      expect(modelMocks.repairs).toEqual([
        expect.objectContaining({
          validationIssues: [
            expect.objectContaining({
              code: "unknown_reference",
              path: ["decision", "contributors", 0, "memberId"],
            }),
          ],
          invalidExtraction: expect.objectContaining({ outcome: "decided" }),
        }),
      ]);
      expect(modelMocks.contexts).toEqual([context, context]);
      expect(resolve).toHaveBeenCalledWith("member", "m9");
      expect(resolve).toHaveBeenCalledWith("member", "m1");
      if (result.status !== "completed") throw new Error("Expected a completed extraction");
      if (result.extraction.outcome !== "decided") throw new Error("Expected a decision");

      expect(result.extraction.decision.contributors).toEqual([
        { memberId: "member-1", kind: "proposed" },
      ]);
    }),
  );
});
