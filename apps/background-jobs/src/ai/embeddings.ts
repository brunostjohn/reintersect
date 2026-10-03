import { type Generated, OpenRouterClient } from "@effect/ai-openrouter";
import { Array, Effect, Number, Option, Order, Schema } from "effect";
import { makeModelRetrySchedule } from "#ai/modelResilience";

const DEFAULT_EMBEDDING_BATCH_SIZE = 256;
const EMBEDDING_BATCH_CONCURRENCY = 4;

export class EmbeddingError extends Schema.TaggedError<EmbeddingError>()("EmbeddingError", {
  message: Schema.String,
}) {}

const embeddingRetrySchedule = makeModelRetrySchedule({
  base: "1 second",
  delayCap: "10 seconds",
  totalBudget: "1 minute",
});

const FloatEmbeddings = Schema.Array(
  Schema.Struct({ index: Schema.Int, embedding: Schema.Array(Schema.Number) }),
);

const byIndex = Order.mapInput(Order.number, (item: { readonly index: number }) => item.index);

interface OpenRouterErrorBody {
  readonly error: { readonly message: string };
}

const fromFailureMessage = (error: { readonly message: string }) =>
  new EmbeddingError({ message: error.message });

const fromErrorResponse = (error: Generated.ClientError<string, OpenRouterErrorBody>) =>
  new EmbeddingError({
    message: `${error._tag} (${error.response.status} ${error.request.method} ${error.request.url}): ${error.cause.error.message}`,
  });

interface EmbedBatchOptions {
  readonly model: string;
  readonly texts: ReadonlyArray<string>;
  readonly dimensions: number | undefined;
}

const embedBatch = Effect.fn("ai.embedTexts.batch")(function* ({
  model,
  texts,
  dimensions,
}: EmbedBatchOptions) {
  const openRouter = yield* OpenRouterClient.OpenRouterClient;

  const response = yield* openRouter.client
    .createEmbeddings({ model, input: texts, dimensions, encoding_format: "float" })
    .pipe(
      Effect.catchTags({
        RequestError: fromFailureMessage,
        ResponseError: fromFailureMessage,
        ParseError: fromFailureMessage,
        BadRequestResponse: fromErrorResponse,
        UnauthorizedResponse: fromErrorResponse,
        PaymentRequiredResponse: fromErrorResponse,
        NotFoundResponse: fromErrorResponse,
        TooManyRequestsResponse: fromErrorResponse,
        InternalServerResponse: fromErrorResponse,
        BadGatewayResponse: fromErrorResponse,
        ServiceUnavailableResponse: fromErrorResponse,
        EdgeNetworkTimeoutResponse: fromErrorResponse,
        ProviderOverloadedResponse: fromErrorResponse,
      }),
      Effect.retry(embeddingRetrySchedule),
    );
  const items = yield* Schema.decodeUnknown(FloatEmbeddings)(response.data).pipe(
    Effect.map(Array.sort(byIndex)),
    Effect.catchTag("ParseError", fromFailureMessage),
  );

  if (items.length !== texts.length) {
    return yield* new EmbeddingError({
      message: `OpenRouter returned ${items.length} embeddings for ${texts.length} texts`,
    });
  }

  if (!Array.every(items, (item, position) => item.index === position)) {
    return yield* new EmbeddingError({
      message: "OpenRouter returned embedding indexes that do not match the batch",
    });
  }

  const usage = Option.fromNullable(response.usage);

  return {
    vectors: Array.map(items, (item) => item.embedding),
    inputTokens: usage.pipe(
      Option.map((reported) => reported.prompt_tokens),
      Option.getOrElse(() => 0),
    ),
    costUsd: usage.pipe(Option.flatMapNullable((reported) => reported.cost)),
  };
});

interface EmbeddingObservability {
  readonly spanName: string;
  readonly properties?: Record<string, string | number>;
}

interface EmbedTextsOptions {
  readonly model: string;
  readonly texts: ReadonlyArray<string>;
  readonly dimensions?: number;
  readonly batchSize?: number;
  readonly observability: EmbeddingObservability;
}

export const embedTexts = Effect.fn("ai.embedTexts")(function* ({
  model,
  texts,
  dimensions,
  batchSize = DEFAULT_EMBEDDING_BATCH_SIZE,
  observability,
}: EmbedTextsOptions) {
  const batches = Array.chunksOf(texts, batchSize);

  yield* Effect.annotateCurrentSpan({
    ...observability.properties,
    "ai.span_name": observability.spanName,
    "ai.model": model,
    "ai.embedding.text_count": texts.length,
    "ai.embedding.batch_count": batches.length,
  });

  const embedded = yield* Effect.forEach(
    batches,
    (batch) => embedBatch({ model, texts: batch, dimensions }),
    { concurrency: EMBEDDING_BATCH_CONCURRENCY },
  );
  const inputTokens = Number.sumAll(Array.map(embedded, (batch) => batch.inputTokens));

  yield* Effect.annotateCurrentSpan("ai.embedding.input_tokens", inputTokens);

  return {
    vectors: Array.flatMap(embedded, (batch) => batch.vectors),
    model,
    inputTokens,
    costUsd: Option.all(Array.map(embedded, (batch) => batch.costUsd)).pipe(
      Option.map(Number.sumAll),
      Option.getOrNull,
    ),
  };
});
