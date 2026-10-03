import { AiError } from "@effect/ai";
import { Generated, OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import {
  Array,
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Ref,
  Schedule,
  Schema,
  Stream,
  TestClock,
} from "effect";
import { isTransientModelFailure } from "#ai/modelResilience";
import { StreamObjectError, streamObject } from "#ai/streamObject";

const MODEL = "anthropic/claude-sonnet-5";
const SERVED_MODEL = "anthropic/claude-sonnet-5-20260901";

type ChatStreamRequest = Parameters<OpenRouterClient.Service["createChatCompletionStream"]>[0];
type ChunkStream = Stream.Stream<OpenRouterClient.ChatStreamingResponseChunk, AiError.AiError>;
type ChunkFields = Partial<typeof OpenRouterClient.ChatStreamingResponseChunk.Encoded>;

class SentRequests extends Context.Tag("streamObject.test/SentRequests")<
  SentRequests,
  Ref.Ref<ReadonlyArray<ChatStreamRequest>>
>() {}

const unusedHttpClient = HttpClient.make(() =>
  Effect.dieMessage("the fake OpenRouter client never sends HTTP requests"),
);

const fakeOpenRouter = (chunks: ChunkStream) =>
  Layer.unwrapEffect(
    Effect.map(SentRequests, (sent) =>
      Layer.mock(OpenRouterClient.OpenRouterClient, {
        client: Generated.make(unusedHttpClient),
        createChatCompletionStream: (request) =>
          Stream.unwrap(Effect.as(Ref.update(sent, Array.append(request)), chunks)),
      }),
    ),
  ).pipe(
    Layer.provideMerge(Layer.effect(SentRequests, Ref.make<ReadonlyArray<ChatStreamRequest>>([]))),
  );

const testLayer = (chunks: ChunkStream) =>
  Layer.mergeAll(fakeOpenRouter(chunks), AiObservabilityTestLayer);

const streamChunk = (fields: ChunkFields) =>
  Schema.decodeSync(OpenRouterClient.ChatStreamingResponseChunk)({
    id: "gen-1",
    model: SERVED_MODEL,
    provider: "Anthropic",
    created: 1_700_000_000,
    choices: [],
    ...fields,
  });

const contentChunk = (content: string) =>
  streamChunk({ choices: [{ index: 0, delta: { role: "assistant", content } }] });

const finishChunk = (finishReason: "stop" | "length") =>
  streamChunk({ choices: [{ index: 0, delta: { content: "" }, finish_reason: finishReason }] });

const usageChunk = streamChunk({
  usage: {
    prompt_tokens: 120,
    completion_tokens: 30,
    total_tokens: 150,
    completion_tokens_details: { reasoning_tokens: 12 },
    prompt_tokens_details: { cached_tokens: 40 },
    cost: 0.0042,
  },
});

const answerChunks = (...parts: ReadonlyArray<string>) =>
  Stream.make(...parts.map(contentChunk), finishChunk("stop"), usageChunk);

const Answer = Schema.Struct({ answer: Schema.String }).annotations({
  description: "The answer to the question",
});

const answerOptions = {
  model: MODEL,
  prompt: "Answer with JSON",
  schema: Answer,
  schemaName: "answer",
  observability: { spanName: "slack_import_grouping", properties: { feature: "slack_import" } },
};

const SENT_REQUEST = {
  method: "POST" as const,
  url: "https://openrouter.ai/api/v1/chat/completions",
  urlParams: [],
  hash: Option.none(),
  headers: {},
};

const responseError = (status: number, reason: "StatusCode" | "Decode" = "StatusCode") =>
  new AiError.HttpResponseError({
    module: "OpenRouterClient",
    method: "streamRequest",
    reason,
    request: SENT_REQUEST,
    response: { status, headers: {} },
  });

const overloaded = responseError(503);

const FAILURE_CASES = [
  { case: "a bad request", error: responseError(400), reason: "rejected" },
  { case: "a rejected key", error: responseError(401), reason: "rejected" },
  { case: "missing credits", error: responseError(402), reason: "rejected" },
  { case: "an unknown model", error: responseError(404), reason: "rejected" },
  { case: "a request timeout", error: responseError(408), reason: "transport" },
  { case: "a rate limit", error: responseError(429), reason: "transport" },
  { case: "a gateway failure", error: responseError(502), reason: "transport" },
  { case: "a body cut off mid-stream", error: responseError(200, "Decode"), reason: "transport" },
  {
    case: "a connection reset",
    error: new AiError.HttpRequestError({
      module: "OpenRouterClient",
      method: "streamRequest",
      reason: "Transport",
      request: SENT_REQUEST,
      description: "read ECONNRESET",
    }),
    reason: "transport",
  },
  {
    case: "an unreadable chunk",
    error: new AiError.MalformedOutput({
      module: "OpenRouterClient",
      method: "streamRequest",
      description: "Expected a chat completion chunk",
    }),
    reason: "malformed",
  },
] as const;

describe("streamObject", () => {
  it.effect("assembles JSON split across chunks and captures usage and cost", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const result = yield* streamObject({
        ...answerOptions,
        reasoningEffort: "low",
        maxOutputTokens: 4000,
      }).pipe(provideTestAiTrace());

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(result).toEqual({
        value: { answer: "42" },
        usage: { inputTokens: 120, outputTokens: 30, reasoningTokens: 12 },
        costUsd: 0.0042,
        model: SERVED_MODEL,
      });
      expect(event?.properties).toMatchObject({
        $ai_span_name: "slack_import_grouping",
        $ai_model: MODEL,
        $ai_output_choices: [
          { role: "assistant", content: [{ type: "text", text: '{"answer":"42"}' }] },
        ],
        $ai_input_tokens: 120,
        $ai_output_tokens: 30,
        $ai_reasoning_tokens: 12,
        $ai_cache_read_input_tokens: 40,
        $ai_total_cost_usd: 0.0042,
        $ai_stop_reason: "stop",
        $ai_is_error: false,
        $ai_model_parameters: {
          reasoning_effort: "low",
          max_tokens: 4000,
          response_format: "json_schema",
          stream: true,
        },
        feature: "slack_import",
        attempt: 1,
      });
    }).pipe(Effect.provide(testLayer(answerChunks('{"ans', 'wer":', '"42"}')))),
  );

  it.effect("requests strict JSON schema output preferring the given providers", () =>
    Effect.gen(function* () {
      const sent = yield* SentRequests;

      yield* streamObject({
        ...answerOptions,
        reasoningEffort: "high",
        temperature: 0.2,
        maxOutputTokens: 4000,
        providerOrder: ["anthropic", "google-vertex"],
        sessionId: "slack-import-1",
      });

      const [request] = yield* Ref.get(sent);

      expect(request).toEqual({
        model: MODEL,
        messages: [{ role: "user", content: "Answer with JSON" }],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "answer",
            description: "The answer to the question",
            schema: {
              type: "object",
              description: "The answer to the question",
              required: ["answer"],
              properties: { answer: { type: "string" } },
              additionalProperties: false,
            },
            strict: true,
          },
        },
        provider: {
          require_parameters: true,
          order: ["anthropic", "google-vertex"],
          allow_fallbacks: true,
        },
        reasoning: { effort: "high" },
        temperature: 0.2,
        max_tokens: 4000,
        session_id: "slack-import-1",
      });
    }).pipe(Effect.provide(testLayer(answerChunks('{"answer":"42"}')))),
  );

  it.effect("pins the provider order when fallbacks are switched off", () =>
    Effect.gen(function* () {
      const sent = yield* SentRequests;

      yield* streamObject({ ...answerOptions, providerOrder: ["cerebras"], allowFallbacks: false });

      const [request] = yield* Ref.get(sent);

      expect(request?.provider).toEqual({
        require_parameters: true,
        order: ["cerebras"],
        allow_fallbacks: false,
      });
    }).pipe(Effect.provide(testLayer(answerChunks('{"answer":"42"}')))),
  );

  it.effect("leaves optional parameters and provider pinning out when not given", () =>
    Effect.gen(function* () {
      const sent = yield* SentRequests;

      yield* streamObject(answerOptions);

      const [request] = yield* Ref.get(sent);

      expect(request?.provider).toEqual({ require_parameters: true });
      expect(request).not.toHaveProperty("reasoning");
      expect(request).not.toHaveProperty("temperature");
      expect(request).not.toHaveProperty("max_tokens");
      expect(request).not.toHaveProperty("session_id");
    }).pipe(Effect.provide(testLayer(answerChunks('{"answer":"42"}')))),
  );

  it.effect("fails as malformed when the assembled text does not decode", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const exit = yield* streamObject(answerOptions).pipe(provideTestAiTrace(), Effect.exit);

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(exit).toStrictEqual(
        Exit.fail(
          new StreamObjectError({
            reason: "malformed",
            message: "Model output did not match the response schema at $.answer (Type)",
          }),
        ),
      );
      expect(event?.properties).toMatchObject({
        $ai_is_error: true,
        $ai_error_type: "StreamObjectError",
        $ai_output_tokens: 30,
        $ai_total_cost_usd: 0.0042,
        $ai_output_choices: [
          { role: "assistant", content: [{ type: "text", text: '{"answer":42}' }] },
        ],
      });
    }).pipe(Effect.provide(testLayer(answerChunks('{"answer":42}')))),
  );

  it.effect("fails as malformed when the text is not JSON at all", () =>
    Effect.gen(function* () {
      const error = yield* streamObject(answerOptions).pipe(Effect.flip);

      expect(error.reason).toBe("malformed");
      expect(isTransientModelFailure(error)).toBe(false);
    }).pipe(Effect.provide(testLayer(answerChunks("Sure! Here is the JSON")))),
  );

  it.effect("fails as truncated when the model stops at the token limit", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const error = yield* streamObject(answerOptions).pipe(provideTestAiTrace(), Effect.flip);

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(error.reason).toBe("truncated");
      expect(isTransientModelFailure(error)).toBe(false);
      expect(event?.properties).toMatchObject({
        $ai_is_error: true,
        $ai_stop_reason: "length",
        $ai_total_cost_usd: 0.0042,
      });
    }).pipe(
      Effect.provide(
        testLayer(Stream.make(contentChunk('{"answer":"4'), finishChunk("length"), usageChunk)),
      ),
    ),
  );

  it.effect("wraps a transport failure with the original message", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const error = yield* streamObject(answerOptions).pipe(provideTestAiTrace(), Effect.flip);

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(error).toStrictEqual(
        new StreamObjectError({ reason: "transport", message: overloaded.message }),
      );
      expect(isTransientModelFailure(error)).toBe(true);
      expect(event?.properties).toMatchObject({
        $ai_is_error: true,
        $ai_http_status: 503,
        $ai_error: { tag: "HttpResponseError", status: 503 },
        $ai_model_parameters: { response_format: "json_schema", stream: true },
        attempt: 1,
      });
      expect(event?.properties).not.toHaveProperty("$ai_output_choices");
    }).pipe(
      Effect.provide(
        testLayer(Stream.concat(Stream.make(contentChunk("{")), Stream.fail(overloaded))),
      ),
    ),
  );

  it.effect.each(FAILURE_CASES)(
    "classifies $case as a $reason failure the retry policy agrees with",
    ({ error, reason }) =>
      Effect.gen(function* () {
        const failure = yield* streamObject(answerOptions).pipe(Effect.flip);

        expect(failure).toStrictEqual(new StreamObjectError({ reason, message: error.message }));
        expect(isTransientModelFailure(failure)).toBe(reason === "transport");
        expect(isTransientModelFailure(error)).toBe(reason === "transport");
      }).pipe(Effect.provide(testLayer(Stream.fail(error)))),
  );

  it.effect("treats an error chunk with a client status as a rejected request", () =>
    Effect.gen(function* () {
      const error = yield* streamObject(answerOptions).pipe(Effect.flip);

      expect(error).toStrictEqual(
        new StreamObjectError({
          reason: "rejected",
          message: "OpenRouter stream error 400: Provider rejected the schema",
        }),
      );
      expect(isTransientModelFailure(error)).toBe(false);
    }).pipe(
      Effect.provide(
        testLayer(
          Stream.make(
            streamChunk({
              error: { code: 400, message: "Provider rejected the schema" },
              choices: [{ index: 0, delta: { content: "" }, finish_reason: "error" }],
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("treats an error chunk from OpenRouter as a transient transport failure", () =>
    Effect.gen(function* () {
      const error = yield* streamObject(answerOptions).pipe(Effect.flip);

      expect(error).toStrictEqual(
        new StreamObjectError({
          reason: "transport",
          message: "OpenRouter stream error 502: Provider disconnected",
        }),
      );
      expect(isTransientModelFailure(error)).toBe(true);
    }).pipe(
      Effect.provide(
        testLayer(
          Stream.make(
            contentChunk('{"answer":'),
            streamChunk({
              error: { code: 502, message: "Provider disconnected" },
              choices: [{ index: 0, delta: { content: "" }, finish_reason: "error" }],
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("keeps waiting on a slow stream without imposing a timeout", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const fiber = yield* Effect.fork(streamObject(answerOptions).pipe(provideTestAiTrace()));

      yield* TestClock.adjust("25 minutes");
      expect(yield* Fiber.poll(fiber)).toStrictEqual(Option.none());

      yield* TestClock.adjust("1 hour");
      const result = yield* Fiber.join(fiber);

      const [event] = yield* posthog.getCapturedAiEvents;

      expect(result.value).toEqual({ answer: "42" });
      expect(event?.properties?.$ai_latency).toBeGreaterThanOrEqual(25 * 60);
    }).pipe(
      Effect.provide(
        testLayer(
          answerChunks('{"answer"', ':"42"}').pipe(Stream.schedule(Schedule.spaced("10 minutes"))),
        ),
      ),
    ),
  );
});
