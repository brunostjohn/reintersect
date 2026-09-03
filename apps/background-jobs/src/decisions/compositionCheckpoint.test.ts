import type { DecidedDecisionExtraction, DecisionComposition } from "@reintersect/decisions";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { COMPOSITION_PROMPT_VERSION, prepareDecisionComposition } from "@reintersect/decisions";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { loadOrGenerateComposition } from "./compositionCheckpoint";

const generationMocks = vi.hoisted(() => ({ calls: 0 }));

vi.mock("#decisions/compositionGeneration", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    generateNormalizedPreparedComposition: EffectRuntime.sync(() => {
      generationMocks.calls += 1;
      throw new Error("Generation must not run for a current checkpoint");
    }),
  };
});

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "member-1", displayName: "Mara" }],
  decision: {
    id: "decision-1",
    statement: "Prepare the composition context.",
    sources: [{ messageId: "post-1", quote: null }],
    contributors: [{ memberId: "member-1", kind: "proposed" }],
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
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const validComposition = {
  schemaVersion: "1",
  title: "Prepare the composition context",
  summary: [
    {
      type: "text",
      text: "The decision prepares composition context.",
      evidence: [{ type: "decision", id: "decision-1" }],
    },
  ],
  context: [],
} satisfies DecisionComposition;

const run = (composition: unknown) => ({
  id: "run-1",
  postId: "post-1",
  privateData: {
    composition,
    compositionPromptVersion: COMPOSITION_PROMPT_VERSION,
    pipelineVersion: "pipeline-1",
  },
});

const TestLayer = Layer.mergeAll(
  Layer.succeed(PrismaService, {} as never),
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

describe("decision composition checkpoint", () => {
  it.effect("reuses a current semantically valid checkpoint without generation", () =>
    Effect.gen(function* () {
      generationMocks.calls = 0;
      const prepared = prepareDecisionComposition(extraction);
      const result = yield* loadOrGenerateComposition(run(validComposition), prepared).pipe(
        Effect.provide(TestLayer),
      );

      expect(Option.isSome(result)).toBe(true);
      expect(generationMocks.calls).toBe(0);
      if (Option.isNone(result)) throw new Error("Expected a reusable composition");
      expect(result.value).toMatchObject(validComposition);
    }),
  );

  it.effect("rejects a current checkpoint with a stale graph reference before generation", () =>
    Effect.gen(function* () {
      generationMocks.calls = 0;
      const prepared = prepareDecisionComposition(extraction);
      const error = yield* loadOrGenerateComposition(
        run({
          ...validComposition,
          summary: [
            {
              type: "text",
              text: "The decision cites a removed node.",
              evidence: [{ type: "evidence", id: "evidence-removed" }],
            },
          ],
        }),
        prepared,
      ).pipe(Effect.provide(TestLayer), Effect.flip);

      expect(error).toMatchObject({
        _tag: "DecisionValidationError",
        issues: [
          {
            code: "unknown_reference",
            path: ["summary", 0, "evidence", 0],
            message: "Unknown reference",
          },
        ],
      });
      expect(generationMocks.calls).toBe(0);
    }),
  );
});
