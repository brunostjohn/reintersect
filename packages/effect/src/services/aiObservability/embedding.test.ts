import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { AiObservability } from "#services/aiObservability/index";
import { AiObservabilityTestLayer, provideTestAiTrace } from "#testFixtures/aiObservability";
import { PosthogTest } from "#testFixtures/posthog";

const embedding = {
  model: "openai/text-embedding-3-small",
  modelProvider: "OpenRouter",
  inputCount: 3,
  inputTokens: 42,
  dimensions: 512,
  latencyMs: 250,
  totalCostUsd: 0.0001,
  spanName: "circle_chat_card_embeddings",
  properties: { organization_id: "org-1", team_id: "team-1" },
} as const;

describe("captureEmbedding", () => {
  it.effect("captures an $ai_embedding event with its tokens and the provider's cost", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability.captureEmbedding(embedding).pipe(provideTestAiTrace());

      const events = yield* posthog.getCapturedEvents;

      expect(yield* posthog.getCapturedAiEvents).toHaveLength(0);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        distinctId: "user-test",
        event: "$ai_embedding",
        groups: { organization: "org-test" },
        properties: {
          $ai_trace_id: "trace-test",
          $ai_parent_id: "trace-test",
          $ai_span_name: "circle_chat_card_embeddings",
          $ai_model: "openai/text-embedding-3-small",
          $ai_provider: "openrouter",
          $ai_base_url: "https://openrouter.ai/api/v1",
          $ai_input_tokens: 42,
          $ai_latency: 0.25,
          $ai_http_status: 200,
          $ai_is_error: false,
          $ai_total_cost_usd: 0.0001,
          billing: "provider",
          embedding_input_count: 3,
          embedding_dimensions: 512,
          organization_id: "org-1",
          team_id: "team-1",
        },
      });
      expect(events[0]?.properties).not.toHaveProperty("$ai_input");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("records a failed call as an error with no tokens", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureEmbedding({
          ...embedding,
          inputTokens: undefined,
          totalCostUsd: undefined,
          error: { tag: "EmbeddingError", message: "provider down" },
        })
        .pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedEvents;

      expect(event?.properties).toMatchObject({
        $ai_input_tokens: 0,
        $ai_is_error: true,
        $ai_error_type: "EmbeddingError",
        $ai_http_status: 500,
      });
      expect(event?.properties).not.toHaveProperty("$ai_total_cost_usd");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("drops fixture models and disabled traces", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureEmbedding({ ...embedding, model: "fixture:echo" })
        .pipe(provideTestAiTrace());
      yield* observability.captureEmbedding(embedding).pipe(provideTestAiTrace({ enabled: false }));

      expect(yield* posthog.getCaptureAttempts).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );
});
