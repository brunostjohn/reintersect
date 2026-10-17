import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import type { LanguageModel, ToolSet } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { APICallError, isStepCount, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { Deferred, Effect, Fiber, Runtime, Schema } from "effect";
import { streamText } from "#ai/vercelSdk/streamText";
import { tool } from "#ai/vercelSdk/tool";
import { AiObservabilityTestLayer, provideTestAiTrace } from "#testFixtures/aiObservability";
import { PosthogTest } from "#testFixtures/posthog";
import { makePostHogTelemetry } from "./index";

const USAGE = {
  inputTokens: { total: 120, noCache: 100, cacheRead: 20, cacheWrite: 0 },
  outputTokens: { total: 30, text: 24, reasoning: 6 },
};

const STREAM_START: LanguageModelV4StreamPart = { type: "stream-start", warnings: [] };

const finish = (unified: "stop" | "tool-calls"): LanguageModelV4StreamPart => ({
  type: "finish",
  usage: USAGE,
  finishReason: { unified, raw: unified },
});

const textParts = (id: string, text: string): LanguageModelV4StreamPart[] => [
  { type: "text-start", id },
  { type: "text-delta", id, delta: text },
  { type: "text-end", id },
];

const TOOL_CALL: LanguageModelV4StreamPart = {
  type: "tool-call",
  toolCallId: "call-1",
  toolName: "getCircles",
  input: JSON.stringify({ limit: 1 }),
};

type StreamResult = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;

const scripted = (chunks: LanguageModelV4StreamPart[], chunkDelayInMs?: number) =>
  Promise.resolve<StreamResult>({
    stream: simulateReadableStream({ chunks: [STREAM_START, ...chunks], chunkDelayInMs }),
  });

const erroring = (error: unknown) =>
  Promise.resolve<StreamResult>({
    stream: new ReadableStream<LanguageModelV4StreamPart>({
      start(controller) {
        controller.error(error);
      },
    }),
  });

const apiCallError = (statusCode: number, isRetryable: boolean) =>
  new APICallError({
    message: "provider failed",
    url: "https://api.anthropic.com/v1/messages",
    requestBodyValues: {},
    statusCode,
    isRetryable,
    responseHeaders: { "retry-after-ms": "1" },
  });

interface ModelOptions {
  readonly provider?: string;
  readonly calls: ReadonlyArray<() => Promise<StreamResult>>;
  readonly onCall?: () => void;
}

const scriptedModel = ({ provider = "anthropic.messages", calls, onCall }: ModelOptions) => {
  const cursor = { next: 0 };

  return new MockLanguageModelV4({
    provider,
    modelId: "claude-sonnet-4-5",
    doStream: () => {
      const call = calls[cursor.next];

      cursor.next += 1;
      onCall?.();

      return call === undefined ? Promise.reject(new Error("unscripted model call")) : call();
    },
  });
};

const getCircles = tool({
  description: "List circles.",
  inputSchema: Schema.Struct({ limit: Schema.Number }),
  runtime: Runtime.defaultRuntime,
  execute: () => Effect.succeed({ ok: true }),
});

class ToolBoom extends Schema.TaggedError<ToolBoom>()("ToolBoom", { message: Schema.String }) {}

const brokenCircles = tool({
  description: "List circles.",
  inputSchema: Schema.Struct({ limit: Schema.Number }),
  runtime: Runtime.defaultRuntime,
  execute: (): Effect.Effect<{ ok: boolean }, ToolBoom> =>
    Effect.fail(new ToolBoom({ message: "boom" })),
});

interface GenerateOptions {
  readonly model: LanguageModel;
  readonly tools?: ToolSet;
  readonly maxRetries?: number;
}

const generate = ({ model, tools, maxRetries = 0 }: GenerateOptions) =>
  Effect.gen(function* () {
    const telemetry = yield* makePostHogTelemetry({
      modelProvider: "AnthropicClaudeCode",
      prompt: { name: "reintersect-agent", version: 4 },
      spanName: "agent_step",
      properties: { attempt: 1 },
      modelParameters: { reasoning_effort: "medium" },
    });

    const { text } = yield* streamText({
      model,
      instructions: "You are helpful.",
      messages: [{ role: "user", content: "hi" }],
      tools,
      maxRetries,
      temperature: 0.2,
      stopWhen: isStepCount(3),
      telemetry: {
        isEnabled: true,
        functionId: "test",
        recordInputs: false,
        recordOutputs: false,
        integrations: [telemetry],
      },
    });

    return yield* text;
  }).pipe(Effect.scoped, provideTestAiTrace({ replaySessionId: "replay-1" }));

const settle = (ms: number) =>
  Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const toolTurn = () => [
  () => scripted([TOOL_CALL, finish("tool-calls")]),
  () => scripted([...textParts("t", "done"), finish("stop")]),
];

describe("makePostHogTelemetry", () => {
  it.effect("captures generations per step and tool spans under the requesting step", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const text = yield* generate({
        model: scriptedModel({ calls: toolTurn() }),
        tools: { getCircles },
      });

      const generations = yield* posthog.getCapturedAiEvents;
      const spans = yield* posthog.getCapturedEvents;
      const [first, second] = generations;
      const [toolSpan] = spans;

      expect(text).toBe("done");
      expect(generations).toHaveLength(2);
      expect(spans).toHaveLength(1);
      expect(first).toMatchObject({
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
          $ai_input: [
            { role: "system", content: "You are helpful." },
            { role: "user", content: "hi" },
          ],
          $ai_output_choices: [
            {
              role: "assistant",
              content: [
                {
                  type: "function",
                  id: "call-1",
                  function: { name: "getCircles", arguments: { limit: 1 } },
                },
              ],
            },
          ],
          $ai_tools: [{ type: "function", function: { name: "getCircles" } }],
          $ai_input_tokens: 100,
          $ai_output_tokens: 30,
          $ai_reasoning_tokens: 6,
          $ai_cache_read_input_tokens: 20,
          $ai_cache_reporting_exclusive: true,
          $ai_stop_reason: "tool-calls",
          $ai_model_parameters: { stream: true, temperature: 0.2, reasoning_effort: "medium" },
          $ai_prompt_name: "reintersect-agent",
          $ai_prompt_version: 4,
          $ai_input_token_price: 0,
          $ai_output_token_price: 0,
          $ai_cache_read_token_price: 0,
          $ai_cache_write_token_price: 0,
          $ai_billable: false,
          billing: "subscription",
          $ai_is_error: false,
          $ai_latency: expect.any(Number),
          $ai_time_to_first_token: expect.any(Number),
          step: 0,
          attempt: 1,
          provider_retries: 0,
          function_id: "test",
        },
      });
      expect(toolSpan).toMatchObject({
        event: "$ai_span",
        properties: {
          $ai_span_id: "call-1",
          $ai_span_name: "getCircles",
          $ai_parent_id: first?.properties?.$ai_span_id,
          $ai_input_state: { limit: 1 },
          $ai_output_state: { ok: true },
          $ai_is_error: false,
          step: 0,
          tool_dynamic: false,
          tool_connector: false,
          tool_input: '{"limit":1}',
          tool_output: '{"ok":true}',
        },
      });
      expect(second?.properties).toMatchObject({
        $ai_stop_reason: "stop",
        $ai_output_choices: [{ role: "assistant", content: [{ type: "text", text: "done" }] }],
        step: 1,
      });
      expect(second?.properties?.$ai_input).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ role: "tool", tool_call_id: "call-1" }),
          expect.objectContaining({
            role: "assistant",
            content: [expect.objectContaining({ type: "function", id: "call-1" })],
          }),
        ]),
      );
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("records a failing tool execution as an error span", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* generate({
        model: scriptedModel({ calls: toolTurn() }),
        tools: { getCircles: brokenCircles },
      });

      const [toolSpan] = yield* posthog.getCapturedEvents;

      expect(yield* posthog.getCapturedAiEvents).toHaveLength(2);
      expect(toolSpan?.properties).toMatchObject({
        $ai_span_id: "call-1",
        $ai_is_error: true,
        $ai_error: { message: expect.stringContaining("boom") },
        tool_error_code: "ToolBoom",
        tool_input: '{"limit":1}',
      });
      expect(toolSpan?.properties).not.toHaveProperty("$ai_output_state");
      expect(toolSpan?.properties).not.toHaveProperty("tool_output");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("records a failed model stream once with its original provider error", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const exit = yield* generate({
        model: scriptedModel({ calls: [() => erroring(apiCallError(500, false))] }),
      }).pipe(Effect.exit);

      const generations = yield* posthog.getCapturedAiEvents;

      expect(exit._tag).toBe("Failure");
      expect(generations).toHaveLength(1);
      expect(generations[0]?.properties).toMatchObject({
        $ai_is_error: true,
        $ai_error: { tag: "AI_APICallError", status: 500 },
        $ai_http_status: 500,
        $ai_prompt_name: "reintersect-agent",
        $ai_input: [
          { role: "system", content: "You are helpful." },
          { role: "user", content: "hi" },
        ],
      });
      expect(generations[0]?.properties).not.toHaveProperty("$ai_output_choices");
      expect(generations[0]?.properties).not.toHaveProperty("cancelled");
      expect(yield* posthog.getCapturedEvents).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("flushes an interrupted model call exactly once as cancelled", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const started = yield* Deferred.make<void>();

      const fiber = yield* generate({
        model: scriptedModel({
          calls: [() => scripted([...textParts("t", "slow answer"), finish("stop")], 40)],
          onCall: () => {
            Deferred.unsafeDone(started, Effect.void);
          },
        }),
      }).pipe(Effect.fork);

      yield* Deferred.await(started);
      yield* settle(10);
      yield* Fiber.interrupt(fiber);
      yield* settle(60);

      const generations = yield* posthog.getCapturedAiEvents;

      expect(generations).toHaveLength(1);
      expect(generations[0]?.properties).toMatchObject({
        cancelled: true,
        aborted: true,
        $ai_is_error: false,
      });
      expect(generations[0]?.properties).not.toHaveProperty("$ai_error");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("keeps one generation across SDK-internal retries and counts them", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const text = yield* generate({
        model: scriptedModel({
          calls: [
            () => Promise.reject(apiCallError(529, true)),
            () => scripted([...textParts("t", "done"), finish("stop")]),
          ],
        }),
        maxRetries: 1,
      });

      const generations = yield* posthog.getCapturedAiEvents;

      expect(text).toBe("done");
      expect(generations).toHaveLength(1);
      expect(generations[0]?.properties).toMatchObject({
        provider_retries: 1,
        $ai_is_error: false,
      });
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("captures nothing for fixture providers", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* generate({
        model: scriptedModel({
          provider: "reintersect.fixture",
          calls: [() => scripted([...textParts("t", "done"), finish("stop")])],
        }),
      });

      expect(yield* posthog.getAiCaptureAttempts).toHaveLength(0);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("keeps the stream completing when PostHog rejects captures", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;

      const text = yield* generate({
        model: scriptedModel({
          calls: [() => scripted([...textParts("t", "done"), finish("stop")])],
        }),
      });

      expect(text).toBe("done");
      expect(yield* posthog.getAiCaptureAttempts).toHaveLength(1);
      expect(yield* posthog.getCapturedAiEvents).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );
});
