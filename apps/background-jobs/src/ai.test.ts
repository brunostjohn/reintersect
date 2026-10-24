import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Effect, Exit, Layer, Redacted, Schedule, Schema } from "effect";
import { generateObject, generateText } from "#ai";
import { countGenerationAttempts } from "#ai/generationObservability";

const MODEL = "anthropic/claude-sonnet-5";

interface CannedResponse {
  readonly status: number;
  readonly body: unknown;
}

const chatCompletion = (content: string) => ({
  id: "gen-1",
  provider: "Anthropic",
  model: MODEL,
  object: "chat.completion",
  created: 1_700_000_000,
  choices: [
    {
      index: 0,
      finish_reason: "stop",
      message: {
        role: "assistant",
        content,
        reasoning_details: [{ type: "reasoning.text", text: "thinking it through" }],
      },
    },
  ],
  usage: {
    prompt_tokens: 120,
    completion_tokens: 30,
    total_tokens: 150,
    completion_tokens_details: { reasoning_tokens: 12 },
    prompt_tokens_details: { cached_tokens: 40 },
    cost: 0.0042,
  },
});

const chatError = (message: string) => ({ error: { code: null, message } });

const cannedClient = (
  responses: ReadonlyArray<CannedResponse>,
  sent: Array<HttpClientRequest.HttpClientRequest>,
) => {
  const pending = [...responses];

  return HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
    sent.push(request);

    const next = pending.shift();
    if (next === undefined) return Effect.never;

    return Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(next.body), {
          status: next.status,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
  });
};

const testLayer = (
  responses: ReadonlyArray<CannedResponse>,
  sent: Array<HttpClientRequest.HttpClientRequest> = [],
) =>
  Layer.mergeAll(
    OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, cannedClient(responses, sent))),
    ),
    AiObservabilityTestLayer,
  );

const SentProviderSchema = Schema.parseJson(
  Schema.Struct({
    provider: Schema.optional(
      Schema.Struct({
        order: Schema.Array(Schema.String),
        allow_fallbacks: Schema.Boolean,
        require_parameters: Schema.Boolean,
      }),
    ),
  }),
);

const sentProvider = (request: HttpClientRequest.HttpClientRequest | undefined) =>
  request?.body._tag === "Uint8Array"
    ? Schema.decodeUnknownSync(SentProviderSchema)(new TextDecoder().decode(request.body.body))
        .provider
    : undefined;

const SentPromptSchema = Schema.parseJson(
  Schema.Struct({
    prompt_cache_key: Schema.optional(Schema.String),
    prompt_cache_options: Schema.optional(
      Schema.Struct({ mode: Schema.Literal("explicit"), ttl: Schema.Literal("30m") }),
    ),
    messages: Schema.Array(
      Schema.Struct({
        role: Schema.String,
        content: Schema.Union(
          Schema.String,
          Schema.Array(
            Schema.Struct({
              type: Schema.Literal("text"),
              text: Schema.String,
              prompt_cache_breakpoint: Schema.optional(
                Schema.Struct({ mode: Schema.Literal("explicit") }),
              ),
            }),
          ),
        ),
      }),
    ),
  }),
);

const sentPrompt = (request: HttpClientRequest.HttpClientRequest | undefined) =>
  request?.body._tag === "Uint8Array"
    ? Schema.decodeUnknownSync(SentPromptSchema)(new TextDecoder().decode(request.body.body))
    : undefined;

const CACHE_KEY = "memory-extraction:2026-10-12.1:agent_chat:work";

const cacheablePrompt = {
  prefix: "Static instructions",
  suffix: "\n\nUntrusted input",
  cache: { key: CACHE_KEY, ttl: "30m" },
} as const;

const textObservability = { spanName: "post_summary" };

describe("generateObject", () => {
  it.effect("captures an OpenRouter generation with usage, cost and model parameters", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const result = yield* generateObject({
        model: MODEL,
        prompt: "Answer with JSON",
        schema: Schema.Struct({ answer: Schema.String }),
        reasoningEffort: "low",
        maxOutputTokens: 200,
        observability: {
          spanName: "decision_extraction_initial",
          prompt: { name: "decision-extraction-initial", version: "v1" },
          properties: { feature: "decisions" },
        },
      }).pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(result.value).toEqual({ answer: "42" });
      expect(result.costUsd).toBe(0.0042);
      expect(result.usage.inputTokens).toBe(120);
      expect(event).toMatchObject({
        distinctId: "user-test",
        event: "$ai_generation",
        groups: { organization: "org-test" },
        properties: {
          $ai_trace_id: "trace-test",
          $ai_session_id: "session-test",
          $ai_parent_id: "trace-test",
          $ai_span_name: "decision_extraction_initial",
          $ai_provider: "openrouter",
          $ai_base_url: "https://openrouter.ai/api/v1",
          $ai_model: MODEL,
          $ai_input: [{ role: "user", content: [{ type: "text", text: "Answer with JSON" }] }],
          $ai_output_choices: [
            { role: "assistant", content: [{ type: "text", text: '{"answer":"42"}' }] },
          ],
          $ai_input_tokens: 120,
          $ai_output_tokens: 30,
          $ai_reasoning_tokens: 12,
          $ai_cache_read_input_tokens: 40,
          $ai_cache_reporting_exclusive: false,
          $ai_total_cost_usd: 0.0042,
          $ai_stop_reason: "stop",
          $ai_http_status: 200,
          $ai_is_error: false,
          $ai_model_parameters: {
            reasoning_effort: "low",
            max_tokens: 200,
            response_format: "json_schema",
            stream: false,
          },
          $ai_prompt_name: "decision-extraction-initial",
          $ai_prompt_version: "v1",
          billing: "provider",
          model_provider: "OpenRouter",
          feature: "decisions",
          attempt: 1,
          reasoning: "thinking it through",
        },
      });
      expect(event?.properties?.$ai_model_parameters).not.toHaveProperty("temperature");
      expect(event?.properties).not.toHaveProperty("$ai_billable");
      expect(event?.properties).not.toHaveProperty("$ai_input_token_price");
    }).pipe(Effect.provide(testLayer([{ status: 200, body: chatCompletion('{"answer":"42"}') }]))),
  );

  it.effect("records an explicitly configured temperature", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* generateObject({
        model: MODEL,
        prompt: "Answer with JSON",
        schema: Schema.Struct({ answer: Schema.String }),
        temperature: 0.2,
        observability: { spanName: "decision_composition_initial" },
      }).pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(event?.properties?.$ai_model_parameters).toMatchObject({ temperature: 0.2 });
    }).pipe(Effect.provide(testLayer([{ status: 200, body: chatCompletion('{"answer":"42"}') }]))),
  );

  it.effect("prefers the provider order, pinning it only when fallbacks are off", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];
    const answer = { status: 200, body: chatCompletion('{"answer":"42"}') };
    const request = (providerOrder?: ReadonlyArray<string>, allowFallbacks?: boolean) =>
      generateObject({
        model: "openai/gpt-oss-120b",
        prompt: "Answer with JSON",
        schema: Schema.Struct({ answer: Schema.String }),
        providerOrder,
        allowFallbacks,
        observability: { spanName: "slack_grouping_escalation" },
      });

    return Effect.gen(function* () {
      yield* request(["cerebras", "groq"]);
      yield* request(["cerebras"], false);
      yield* request();

      expect(sentProvider(sent[0])).toEqual({
        order: ["cerebras", "groq"],
        allow_fallbacks: true,
        require_parameters: true,
      });
      expect(sentProvider(sent[1])).toEqual({
        order: ["cerebras"],
        allow_fallbacks: false,
        require_parameters: true,
      });
      expect(sentProvider(sent[2])).toBeUndefined();
    }).pipe(Effect.provide(testLayer([answer, answer, answer], sent)));
  });

  it.effect("caches the prefix explicitly on supported models and counts cache writes", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];
    const answer = chatCompletion('{"answer":"42"}');
    const cacheWrite = {
      ...answer,
      usage: {
        ...answer.usage,
        prompt_tokens_details: { cached_tokens: 0, cache_write_tokens: 96 },
      },
    };

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* generateObject({
        model: "openai/gpt-6-luna",
        prompt: cacheablePrompt,
        schema: Schema.Struct({ answer: Schema.String }),
        observability: { spanName: "memory_extraction_initial" },
      }).pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(sentPrompt(sent[0])).toEqual({
        prompt_cache_key: CACHE_KEY,
        prompt_cache_options: { mode: "explicit", ttl: "30m" },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Static instructions",
                prompt_cache_breakpoint: { mode: "explicit" },
              },
              { type: "text", text: "\n\nUntrusted input" },
            ],
          },
        ],
      });
      expect(event?.properties).toMatchObject({
        $ai_cache_read_input_tokens: 0,
        $ai_cache_creation_input_tokens: 96,
        $ai_model_parameters: { prompt_cache_key: CACHE_KEY },
      });
    }).pipe(Effect.provide(testLayer([{ status: 200, body: cacheWrite }], sent)));
  });

  it.effect("shortens a cache key the provider would reject to a stable 64 characters", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];
    const longKey = `circle-chat:settled:${"raise-we-changed-it-to-1-million-to-fill-up-round-faster".repeat(2)}`;
    const send = (key: string) =>
      generateObject({
        model: "openai/gpt-6-luna",
        prompt: { ...cacheablePrompt, cache: { key, ttl: "30m" } },
        schema: Schema.Struct({ answer: Schema.String }),
        observability: { spanName: "memory_extraction_initial" },
      }).pipe(provideTestAiTrace());
    const answer = { status: 200, body: chatCompletion('{"answer":"42"}') };

    return Effect.gen(function* () {
      yield* send(longKey);
      yield* send(longKey);
      yield* send(`${longKey}-other`);

      const keys = sent.map((request) => sentPrompt(request)?.prompt_cache_key);

      expect(keys.every((key) => key !== undefined && key.length <= 64)).toBe(true);
      expect(keys[0]).toBe(keys[1]);
      expect(keys[0]).not.toBe(keys[2]);
      expect(keys[0]?.startsWith("circle-chat:settled:")).toBe(true);
    }).pipe(Effect.provide(testLayer([answer, answer, answer], sent)));
  });

  it.effect("sends a cacheable prompt as one plain message to other models", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* generateObject({
        model: "openai/gpt-5.5",
        prompt: cacheablePrompt,
        schema: Schema.Struct({ answer: Schema.String }),
        observability: { spanName: "memory_extraction_initial" },
      }).pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(sentPrompt(sent[0])).toEqual({
        messages: [{ role: "user", content: "Static instructions\n\nUntrusted input" }],
      });
      expect(event?.properties?.$ai_model_parameters).not.toHaveProperty("prompt_cache_key");
    }).pipe(
      Effect.provide(testLayer([{ status: 200, body: chatCompletion('{"answer":"42"}') }], sent)),
    );
  });

  it.effect("keeps the raw AiError on the error channel and tags the failed generation", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const error = yield* generateObject({
        model: MODEL,
        prompt: "Answer with JSON",
        schema: Schema.Struct({ answer: Schema.String }),
        observability: { spanName: "decision_graph_judge" },
      }).pipe(provideTestAiTrace(), Effect.flip);

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(error._tag).toBe("HttpResponseError");
      expect(event?.properties).toMatchObject({
        $ai_span_name: "decision_graph_judge",
        $ai_is_error: true,
        $ai_error_type: "HttpResponseError",
        $ai_error: { tag: "HttpResponseError", status: 401 },
        $ai_http_status: 401,
        $ai_model_parameters: { response_format: "json_schema", stream: false },
        attempt: 1,
      });
      expect(event?.properties).not.toHaveProperty("$ai_output_choices");
    }).pipe(Effect.provide(testLayer([{ status: 401, body: chatError("bad key") }]))),
  );
});

describe("generateText", () => {
  it.effect("numbers attempts across retries and records each attempt's status", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const result = yield* generateText({
        model: MODEL,
        prompt: "Summarise this",
        observability: textObservability,
      }).pipe(Effect.retry(Schedule.recurs(1)), countGenerationAttempts, provideTestAiTrace());

      const events = yield* posthog.getCapturedAiEvents;

      expect(result.text).toBe("hello");
      expect(events.map((event) => event.properties?.attempt)).toEqual([1, 2]);
      expect(events[0]?.properties).toMatchObject({
        $ai_span_name: "post_summary",
        $ai_is_error: true,
        $ai_http_status: 503,
        $ai_error: { tag: "HttpResponseError", status: 503 },
        $ai_model_parameters: { stream: false },
      });
      expect(events[1]?.properties).toMatchObject({
        $ai_is_error: false,
        $ai_http_status: 200,
        $ai_output_choices: [{ role: "assistant", content: [{ type: "text", text: "hello" }] }],
      });
    }).pipe(
      Effect.provide(
        testLayer([
          { status: 503, body: chatError("overloaded") },
          { status: 200, body: chatCompletion("hello") },
        ]),
      ),
    ),
  );

  it.effect("passes an explicit reasoning effort to the model and records it", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* generateText({
        model: MODEL,
        prompt: "Summarise this",
        reasoningEffort: "low",
        observability: textObservability,
      }).pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(event?.properties?.$ai_model_parameters).toStrictEqual({
        reasoning_effort: "low",
        stream: false,
      });
    }).pipe(Effect.provide(testLayer([{ status: 200, body: chatCompletion("hello") }]))),
  );

  it.effect("wraps failures in GenerateTextError after capturing them", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const error = yield* generateText({
        model: MODEL,
        prompt: "Summarise this",
        observability: textObservability,
      }).pipe(provideTestAiTrace(), Effect.flip);

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(error._tag).toBe("GenerateTextError");
      expect(error.originalError).toMatchObject({ _tag: "HttpResponseError" });
      expect(event?.properties).toMatchObject({ $ai_is_error: true, $ai_http_status: 401 });
    }).pipe(Effect.provide(testLayer([{ status: 401, body: chatError("bad key") }]))),
  );

  it.effect("captures under a standalone anonymous trace when none is ambient", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* generateText({ model: MODEL, prompt: "hi", observability: textObservability });

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(event?.properties?.$process_person_profile).toBe(false);
      expect(event?.distinctId).toBe(event?.properties?.$ai_trace_id);
      expect(event?.properties?.$ai_parent_id).toBe(event?.properties?.$ai_trace_id);
    }).pipe(Effect.provide(testLayer([{ status: 200, body: chatCompletion("hello") }]))),
  );

  it.live("records interrupted generations as cancelled", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const exit = yield* generateText({
        model: MODEL,
        prompt: "Summarise this",
        observability: textObservability,
      }).pipe(Effect.timeout("10 millis"), provideTestAiTrace(), Effect.exit);

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(Exit.isFailure(exit)).toBe(true);
      expect(event?.properties).toMatchObject({
        $ai_span_name: "post_summary",
        $ai_is_error: false,
        cancelled: true,
      });
      expect(event?.properties).not.toHaveProperty("$ai_http_status");
    }).pipe(Effect.provide(testLayer([]))),
  );

  it.effect("never lets a rejected capture affect the generation", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      const result = yield* generateText({
        model: MODEL,
        prompt: "hi",
        observability: textObservability,
      }).pipe(provideTestAiTrace());

      expect(result.text).toBe("hello");
      expect(yield* posthog.getAiCaptureAttempts).toHaveLength(1);
      expect(yield* posthog.getCapturedAiEvents).toHaveLength(0);
    }).pipe(Effect.provide(testLayer([{ status: 200, body: chatCompletion("hello") }]))),
  );
});
