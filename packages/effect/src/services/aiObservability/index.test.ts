import { describe, expect, it } from "@effect/vitest";
import { Cause, ConfigProvider, Effect, Fiber, Layer, Option, Schema, TestClock } from "effect";
import {
  AiObservability,
  AiObservabilityDisabled,
  AiObservabilityFromConfig,
  AiPrivacyMode,
  assistantMessage,
  currentAiTrace,
  setAiTraceOutput,
  textPart,
  userText,
  withAiSpan,
  withAiTrace,
} from "#services/aiObservability/index";
import { AiObservabilityTestLayer, provideTestAiTrace } from "#testFixtures/aiObservability";
import { PosthogTest, PosthogTestLayer } from "#testFixtures/posthog";

class Boom extends Schema.TaggedError<Boom>()("Boom", { message: Schema.String }) {}

const subscriptionGeneration = {
  model: "claude-sonnet-4-5",
  modelProvider: "AnthropicClaudeCode",
  providerId: "anthropic.messages",
  input: [userText("hi")],
  output: [assistantMessage([textPart("hello")])],
  usage: {
    inputTokens: 10,
    outputTokens: 5,
    cacheReadInputTokens: 3,
    cacheReportingExclusive: true,
  },
  latencyMs: 1500,
  stopReason: "stop",
  prompt: { name: "reintersect-agent", version: 4 },
  spanName: "agent_step",
  properties: { attempt: 1 },
} as const;

const PrivacyLayer = AiObservability.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(ConfigProvider.fromMap(new Map([["POSTHOG_AI_PRIVACY_MODE", "true"]]))),
  ),
  Layer.provideMerge(PosthogTestLayer),
);

describe("AiObservability", () => {
  it.effect("captures subscription generations on the AI lane with forced zero prices", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureGeneration({ ...subscriptionGeneration, totalCostUsd: 9 })
        .pipe(provideTestAiTrace({ replaySessionId: "replay-1" }));

      const aiEvents = yield* posthog.getCapturedAiEvents;
      const regularEvents = yield* posthog.getCapturedEvents;

      expect(regularEvents).toHaveLength(0);
      expect(aiEvents).toHaveLength(1);
      expect(aiEvents[0]).toMatchObject({
        distinctId: "user-test",
        event: "$ai_generation",
        groups: { organization: "org-test" },
        properties: {
          $ai_trace_id: "trace-test",
          $ai_session_id: "session-test",
          $session_id: "replay-1",
          $ai_parent_id: "trace-test",
          $ai_span_name: "agent_step",
          $ai_model: "claude-sonnet-4-5",
          $ai_provider: "anthropic",
          $ai_base_url: "https://api.anthropic.com/v1",
          $ai_input: [{ role: "user", content: "hi" }],
          $ai_output_choices: [{ role: "assistant", content: [{ type: "text", text: "hello" }] }],
          $ai_input_tokens: 10,
          $ai_output_tokens: 5,
          $ai_cache_read_input_tokens: 3,
          $ai_cache_reporting_exclusive: true,
          $ai_latency: 1.5,
          $ai_http_status: 200,
          $ai_is_error: false,
          $ai_stop_reason: "stop",
          $ai_prompt_name: "reintersect-agent",
          $ai_prompt_version: 4,
          $ai_input_token_price: 0,
          $ai_output_token_price: 0,
          $ai_cache_read_token_price: 0,
          $ai_cache_write_token_price: 0,
          $ai_billable: false,
          billing: "subscription",
          model_provider: "AnthropicClaudeCode",
          attempt: 1,
          $ai_lib: "reintersect",
          source: "local",
        },
      });
      expect(aiEvents[0]?.properties).not.toHaveProperty("$ai_total_cost_usd");
      expect(aiEvents[0]?.properties?.$ai_span_id).toEqual(expect.any(String));
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("prices OpenRouter generations from the provider and passes the reported total", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureGeneration({
          ...subscriptionGeneration,
          model: "anthropic/claude-sonnet-5",
          modelProvider: "OpenRouter",
          providerId: undefined,
          totalCostUsd: 0.0042,
        })
        .pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(event?.properties).toMatchObject({
        $ai_provider: "openrouter",
        $ai_base_url: "https://openrouter.ai/api/v1",
        $ai_total_cost_usd: 0.0042,
        billing: "provider",
      });
      expect(event?.properties).not.toHaveProperty("$ai_input_token_price");
      expect(event?.properties).not.toHaveProperty("$ai_billable");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("records failures and cancellations without raising", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureGeneration({
          ...subscriptionGeneration,
          output: undefined,
          error: { tag: "HttpResponseError", message: "overloaded", status: 503 },
        })
        .pipe(provideTestAiTrace());
      yield* observability
        .captureGeneration({ ...subscriptionGeneration, output: undefined, cancelled: true })
        .pipe(provideTestAiTrace());

      const [failed, cancelled] = yield* posthog.getCapturedAiEvents;

      expect(failed?.properties).toMatchObject({
        $ai_is_error: true,
        $ai_error: { tag: "HttpResponseError", status: 503, message: "overloaded" },
        $ai_error_type: "HttpResponseError",
        $ai_http_status: 503,
      });
      expect(cancelled?.properties).toMatchObject({ $ai_is_error: false, cancelled: true });
      expect(cancelled?.properties).not.toHaveProperty("$ai_http_status");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("drops fixture generations and disabled traces", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureGeneration({ ...subscriptionGeneration, providerId: "reintersect.fixture" })
        .pipe(provideTestAiTrace());
      yield* observability
        .captureGeneration({ ...subscriptionGeneration, model: "fixture:echo" })
        .pipe(provideTestAiTrace());
      yield* observability
        .captureGeneration(subscriptionGeneration)
        .pipe(provideTestAiTrace({ enabled: false }));

      expect(yield* posthog.getAiCaptureAttempts).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("captures anonymously when the trace has no distinct id", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureGeneration(subscriptionGeneration)
        .pipe(provideTestAiTrace({ distinctId: undefined, groups: undefined }));

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(event).toMatchObject({
        distinctId: "trace-test",
        properties: { $process_person_profile: false },
      });
      expect(event).not.toHaveProperty("groups");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("emits a trace with the recorded output, latency and outcome", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const result = yield* Effect.gen(function* () {
        yield* TestClock.adjust("2 seconds");
        yield* setAiTraceOutput({ text: "done" });
        return "ok";
      }).pipe(
        withAiTrace({
          name: "agent_turn",
          traceId: "turn-1",
          distinctId: "user-1",
          sessionId: "chat-1",
          input: { question: "hi" },
          properties: { feature: "agent" },
        }),
      );

      const [trace] = yield* posthog.getCapturedEvents;

      expect(result).toBe("ok");
      expect(trace).toMatchObject({
        distinctId: "user-1",
        event: "$ai_trace",
        properties: {
          $ai_trace_id: "turn-1",
          $ai_session_id: "chat-1",
          $ai_span_name: "agent_turn",
          $ai_latency: 2,
          $ai_input_state: { question: "hi" },
          $ai_output_state: { text: "done" },
          $ai_is_error: false,
          outcome: "responded",
          feature: "agent",
        },
      });
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("marks failed and interrupted traces", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const failed = yield* Effect.fail(new Boom({ message: "nope" })).pipe(
        withAiTrace({ name: "decision_run", traceId: "run-1" }),
        Effect.exit,
      );
      const fiber = yield* Effect.never.pipe(
        withAiTrace({ name: "agent_turn", traceId: "turn-2" }),
        Effect.fork,
      );
      yield* Effect.yieldNow();
      yield* Fiber.interrupt(fiber);

      const [failedTrace, cancelledTrace] = yield* posthog.getCapturedEvents;

      expect(failed._tag).toBe("Failure");
      expect(failedTrace?.properties).toMatchObject({
        $ai_trace_id: "run-1",
        $ai_is_error: true,
        $ai_error: { tag: "Boom", message: "nope" },
        outcome: "failed",
      });
      expect(cancelledTrace?.properties).toMatchObject({
        $ai_trace_id: "turn-2",
        $ai_is_error: false,
        cancelled: true,
        outcome: "cancelled",
      });
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("nests generations under spans", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      const value = yield* observability
        .captureGeneration(subscriptionGeneration)
        .pipe(
          Effect.as(42),
          withAiSpan({ name: "decision_extraction", input: { count: 1 }, output: (v) => ({ v }) }),
          provideTestAiTrace(),
        );

      const [generation] = yield* posthog.getCapturedAiEvents;
      const [span] = yield* posthog.getCapturedEvents;

      expect(value).toBe(42);
      expect(span?.properties).toMatchObject({
        $ai_span_name: "decision_extraction",
        $ai_parent_id: "trace-test",
        $ai_input_state: { count: 1 },
        $ai_output_state: { v: 42 },
        $ai_is_error: false,
      });
      expect(generation?.properties?.$ai_parent_id).toBe(span?.properties?.$ai_span_id);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("records failure output on failed spans", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const exit = yield* Effect.fail(new Boom({ message: "nope" })).pipe(
        withAiSpan({
          name: "agent_attempt",
          output: () => ({ succeeded: true }),
          failureOutput: (cause) => ({ failed: Cause.isFailure(cause) }),
        }),
        provideTestAiTrace(),
        Effect.exit,
      );

      const [span] = yield* posthog.getCapturedEvents;

      expect(exit._tag).toBe("Failure");
      expect(span?.properties).toMatchObject({
        $ai_span_name: "agent_attempt",
        $ai_output_state: { failed: true },
        $ai_is_error: true,
        $ai_error: { tag: "Boom", message: "nope" },
      });
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("accepts the data-first form so pipeables infer the span output type", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const value = yield* withAiSpan(Effect.succeed({ count: 3 }), {
        name: "decision_composition",
        output: (result) => ({ count: result.count }),
      }).pipe(provideTestAiTrace());

      const [span] = yield* posthog.getCapturedEvents;

      expect(value).toEqual({ count: 3 });
      expect(span?.properties).toMatchObject({
        $ai_span_name: "decision_composition",
        $ai_output_state: { count: 3 },
      });
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("keeps the caller succeeding when PostHog rejects the capture", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      yield* observability.captureGeneration(subscriptionGeneration).pipe(provideTestAiTrace());

      expect(yield* posthog.getAiCaptureAttempts).toHaveLength(1);
      expect(yield* posthog.getCapturedAiEvents).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("omits prompt content in privacy mode", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureGeneration({
          ...subscriptionGeneration,
          reasoningText: "secret",
          error: { tag: "Boom", message: "secret detail" },
        })
        .pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(event?.properties).toMatchObject({ $ai_input_tokens: 10, $ai_error: { tag: "Boom" } });
      expect(event?.properties).not.toHaveProperty("$ai_input");
      expect(event?.properties).not.toHaveProperty("$ai_output_choices");
      expect(event?.properties).not.toHaveProperty("reasoning");
      expect(event?.properties?.$ai_error).not.toHaveProperty("message");
    }).pipe(Effect.provide(PrivacyLayer)),
  );

  it.effect("omits prompt content for a call run in AI privacy mode", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;
      const posthog = yield* PosthogTest;

      yield* observability
        .captureGeneration({ ...subscriptionGeneration, reasoningText: "secret" })
        .pipe(
          withAiSpan({ name: "naming", input: { prompt: "secret" }, output: () => "secret" }),
          withAiTrace({ name: "private_trace", input: { prompt: "secret" } }),
          Effect.locally(AiPrivacyMode, true),
        );
      yield* observability.captureGeneration(subscriptionGeneration).pipe(provideTestAiTrace());

      const [privateGeneration, publicGeneration] = yield* posthog.getCapturedAiEvents;
      const others = yield* posthog.getCapturedEvents;

      expect(privateGeneration?.properties).toMatchObject({ $ai_input_tokens: 10 });
      expect(privateGeneration?.properties).not.toHaveProperty("$ai_input");
      expect(privateGeneration?.properties).not.toHaveProperty("$ai_output_choices");
      expect(privateGeneration?.properties).not.toHaveProperty("reasoning");
      expect(publicGeneration?.properties).toHaveProperty("$ai_input");
      expect(others.map(({ event }) => event).sort()).toEqual(["$ai_span", "$ai_trace"]);
      expect(
        others.flatMap(({ properties }) =>
          Object.keys(properties ?? {}).filter((key) => key.endsWith("_state")),
        ),
      ).toEqual([]);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.scoped("falls back to the disabled layer when the posthog credentials are absent", () =>
    Effect.gen(function* () {
      const observability = yield* AiObservability;

      yield* observability.captureGeneration(subscriptionGeneration).pipe(provideTestAiTrace());
      const trace = yield* currentAiTrace.pipe(withAiTrace({ name: "eval_run" }));

      expect(Option.isSome(trace)).toBe(true);
    }).pipe(
      Effect.provide(
        AiObservabilityFromConfig.pipe(
          Layer.provide(Layer.setConfigProvider(ConfigProvider.fromMap(new Map()))),
        ),
      ),
    ),
  );

  it.effect("provides the trace context even when capture is disabled", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const trace = yield* currentAiTrace.pipe(withAiTrace({ name: "eval_run" }));

      expect(Option.isSome(trace)).toBe(true);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(0);
    }).pipe(Effect.provide(Layer.merge(AiObservabilityDisabled, PosthogTestLayer))),
  );
});
