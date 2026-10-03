import type { ReasoningEffort } from "#ai";
import { Tool } from "@effect/ai";
import { type Generated, OpenRouterClient } from "@effect/ai-openrouter";
import { Array, Clock, Effect, Option, ParseResult, Predicate, Schema, Stream } from "effect";
import {
  captureStreamedGenerationExit,
  type GenerationObservability,
  nextGenerationAttempt,
} from "#ai/generationObservability";
import { isTransientStatus, modelFailureKind } from "#ai/modelResilience";

const MAX_REPORTED_ISSUES = 3;

export class StreamObjectError extends Schema.TaggedError<StreamObjectError>()(
  "StreamObjectError",
  {
    reason: Schema.Literal("transport", "rejected", "truncated", "malformed"),
    message: Schema.String,
  },
) {}

interface StreamObjectOptions<A, I extends Record<string, unknown>, R> {
  readonly model: string;
  readonly prompt: string;
  readonly schema: Schema.Schema<A, I, R>;
  readonly schemaName: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly providerOrder?: ReadonlyArray<string>;
  readonly allowFallbacks?: boolean;
  readonly sessionId?: string;
  readonly observability: GenerationObservability;
}

type ChatStreamRequest = Parameters<OpenRouterClient.Service["createChatCompletionStream"]>[0];

const chatStreamRequest = <A, I extends Record<string, unknown>, R>(
  options: StreamObjectOptions<A, I, R>,
): ChatStreamRequest => ({
  model: options.model,
  messages: [{ role: "user", content: options.prompt }],
  response_format: {
    type: "json_schema",
    json_schema: {
      name: options.schemaName,
      description:
        Tool.getDescriptionFromSchemaAst(options.schema.ast) ?? "Respond with a JSON object",
      schema: Tool.getJsonSchemaFromSchemaAst(options.schema.ast),
      strict: true,
    },
  },
  provider: {
    require_parameters: true,
    ...(options.providerOrder === undefined
      ? {}
      : { order: [...options.providerOrder], allow_fallbacks: options.allowFallbacks ?? true }),
  },
  ...(options.reasoningEffort === undefined
    ? {}
    : { reasoning: { effort: options.reasoningEffort } }),
  ...(options.temperature === undefined ? {} : { temperature: options.temperature }),
  ...(options.maxOutputTokens === undefined ? {} : { max_tokens: options.maxOutputTokens }),
  ...(options.sessionId === undefined ? {} : { session_id: options.sessionId }),
});

const modelParameters = <A, I extends Record<string, unknown>, R>(
  options: StreamObjectOptions<A, I, R>,
) => ({
  ...(options.reasoningEffort === undefined ? {} : { reasoning_effort: options.reasoningEffort }),
  ...(options.temperature === undefined ? {} : { temperature: options.temperature }),
  ...(options.maxOutputTokens === undefined ? {} : { max_tokens: options.maxOutputTokens }),
  response_format: "json_schema",
  stream: true,
});

type ChunkError = NonNullable<OpenRouterClient.ChatStreamingResponseChunk["error"]>;

interface StreamedCompletion {
  readonly text: string;
  readonly servedModel: Option.Option<string>;
  readonly finishReason: Option.Option<string>;
  readonly usage: Option.Option<Generated.ChatGenerationTokenUsage>;
  readonly streamError: Option.Option<ChunkError>;
}

const emptyCompletion: StreamedCompletion = {
  text: "",
  servedModel: Option.none(),
  finishReason: Option.none(),
  usage: Option.none(),
  streamError: Option.none(),
};

const streamErrorMessage = ({ code, message }: ChunkError) =>
  Predicate.isNull(code)
    ? `OpenRouter stream error: ${message}`
    : `OpenRouter stream error ${code}: ${message}`;

const streamErrorReason = ({ code }: ChunkError) =>
  Predicate.isNumber(code) && !isTransientStatus(code) ? "rejected" : "transport";

const appendChunk = (
  completion: StreamedCompletion,
  chunk: OpenRouterClient.ChatStreamingResponseChunk,
) => {
  const choice = Array.head(chunk.choices);

  return {
    text:
      completion.text +
      Option.getOrElse(
        Option.flatMapNullable(choice, ({ delta }) => delta?.content),
        () => "",
      ),
    servedModel: Option.orElse(Option.fromNullable(chunk.model), () => completion.servedModel),
    finishReason: Option.orElse(
      Option.flatMapNullable(choice, ({ finish_reason }) => finish_reason),
      () => completion.finishReason,
    ),
    usage: Option.orElse(Option.fromNullable(chunk.usage), () => completion.usage),
    streamError: Option.orElse(completion.streamError, () => Option.fromNullable(chunk.error)),
  };
};

const issuePath = (path: ReadonlyArray<PropertyKey>) =>
  `$${Array.map(path, (key) => (Predicate.isNumber(key) ? "[]" : `.${String(key)}`)).join("")}`;

const malformedMessage = (error: ParseResult.ParseError) => {
  const issues = Array.dedupe(
    Array.map(
      ParseResult.ArrayFormatter.formatErrorSync(error),
      (issue) => `${issuePath(issue.path)} (${issue._tag})`,
    ),
  );

  return `Model output did not match the response schema at ${Array.take(issues, MAX_REPORTED_ISSUES).join(", ")}`;
};

const settleCompletion = Effect.fn("streamObject.settle")(function* <A, I, R>(
  completion: StreamedCompletion,
  schema: Schema.Schema<A, I, R>,
) {
  if (Option.isSome(completion.streamError)) {
    return yield* new StreamObjectError({
      reason: streamErrorReason(completion.streamError.value),
      message: streamErrorMessage(completion.streamError.value),
    });
  }
  if (Option.contains(completion.finishReason, "length")) {
    return yield* new StreamObjectError({
      reason: "truncated",
      message: "Model output reached the token limit before the JSON object was complete",
    });
  }

  return yield* Schema.decodeUnknown(Schema.parseJson(schema))(completion.text).pipe(
    Effect.catchTag("ParseError", (error) =>
      Effect.fail(new StreamObjectError({ reason: "malformed", message: malformedMessage(error) })),
    ),
  );
});

export const streamObject = Effect.fn("streamObject")(function* <
  A,
  I extends Record<string, unknown>,
  R,
>(options: StreamObjectOptions<A, I, R>) {
  const openRouter = yield* OpenRouterClient.OpenRouterClient;

  yield* Effect.annotateCurrentSpan({ model: options.model, schemaName: options.schemaName });

  const startedAt = yield* Clock.currentTimeMillis;
  const attempt = yield* nextGenerationAttempt;

  const generation = yield* openRouter.createChatCompletionStream(chatStreamRequest(options)).pipe(
    Stream.runFold(emptyCompletion, appendChunk),
    Effect.flatMap((completion) =>
      Effect.map(Effect.exit(settleCompletion(completion, options.schema)), (settled) => ({
        ...completion,
        settled,
      })),
    ),
    Effect.onExit((exit) =>
      captureStreamedGenerationExit({
        attempt,
        exit,
        model: options.model,
        modelParameters: modelParameters(options),
        observability: options.observability,
        prompt: options.prompt,
        startedAt,
      }),
    ),
    Effect.mapError(
      (error) => new StreamObjectError({ reason: modelFailureKind(error), message: error.message }),
    ),
  );
  const value = yield* generation.settled;

  return {
    value,
    usage: Option.match(generation.usage, {
      onNone: () => ({ inputTokens: 0, outputTokens: 0, reasoningTokens: null }),
      onSome: (usage) => ({
        inputTokens: usage.prompt_tokens,
        outputTokens: usage.completion_tokens,
        reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? null,
      }),
    }),
    costUsd: Option.getOrNull(Option.flatMapNullable(generation.usage, ({ cost }) => cost)),
    model: Option.getOrElse(generation.servedModel, () => options.model),
  };
});
