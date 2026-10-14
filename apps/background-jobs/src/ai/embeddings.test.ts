import { Generated, OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { AiObservabilityTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Exit, Fiber, Layer, Order, Ref, Schema, TestClock } from "effect";
import { EmbeddingError, embedTexts } from "#ai/embeddings";

const MODEL = "voyageai/voyage-4-lite";
const OBSERVABILITY = { spanName: "chat_import_grouping" };
const EMBEDDINGS_URL = "https://openrouter.ai/api/v1/embeddings";

type CreateEmbeddings = Generated.Client["createEmbeddings"];
type EmbeddingsRequest = Parameters<CreateEmbeddings>[0];

const channelTexts = (count: number) => Array.makeBy(count, (position) => `channel-${position}`);

const vectorFor = (text: string) => [Number.parseInt(text.slice("channel-".length), 10), 0.5];

const requestTexts = (request: EmbeddingsRequest) =>
  Schema.decodeUnknownSync(Schema.Array(Schema.String))(request.input);

const shuffledResponse = (texts: ReadonlyArray<string>) => ({
  object: "list" as const,
  model: MODEL,
  data: Array.reverse(
    Array.map(texts, (text, index) => ({
      object: "embedding" as const,
      embedding: vectorFor(text),
      index,
    })),
  ),
  usage: { prompt_tokens: texts.length * 3, total_tokens: texts.length * 3, cost: 0.25 },
});

const openRouterOnly = (createEmbeddings: CreateEmbeddings) =>
  Layer.succeed(OpenRouterClient.OpenRouterClient, { client: { createEmbeddings } } as never);

const openRouterWith = (createEmbeddings: CreateEmbeddings) =>
  Layer.merge(openRouterOnly(createEmbeddings), AiObservabilityDisabled);

const observedOpenRouterWith = (createEmbeddings: CreateEmbeddings) =>
  Layer.merge(openRouterOnly(createEmbeddings), AiObservabilityTestLayer);

const errorResponse = (status: number) =>
  HttpClientResponse.fromWeb(
    HttpClientRequest.post(EMBEDDINGS_URL),
    new Response(null, { status }),
  );

describe("embedTexts", () => {
  it.effect("keeps input order across batches whose responses arrive shuffled", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<EmbeddingsRequest>>([]);
      const texts = channelTexts(10);

      const result = yield* embedTexts({
        model: MODEL,
        texts,
        dimensions: 512,
        batchSize: 3,
        observability: OBSERVABILITY,
      }).pipe(
        Effect.provide(
          openRouterWith((request) =>
            Ref.update(requests, Array.append(request)).pipe(
              Effect.as(shuffledResponse(requestTexts(request))),
            ),
          ),
        ),
      );
      const sent = yield* Ref.get(requests);

      expect(result).toEqual({
        vectors: Array.map(texts, vectorFor),
        model: MODEL,
        inputTokens: 30,
        costUsd: 1,
      });
      expect(
        Array.sort(
          Array.map(sent, (request) => requestTexts(request).length),
          Order.number,
        ),
      ).toEqual([1, 3, 3, 3]);
      expect(sent[0]).toMatchObject({ model: MODEL, dimensions: 512, encoding_format: "float" });
    }),
  );

  it.effect("runs at most four batches at once", () =>
    Effect.gen(function* () {
      const inFlight = yield* Ref.make(0);
      const peak = yield* Ref.make(0);

      const fiber = yield* embedTexts({
        model: MODEL,
        texts: channelTexts(10),
        batchSize: 1,
        observability: OBSERVABILITY,
      }).pipe(
        Effect.provide(
          openRouterWith((request) =>
            Effect.gen(function* () {
              const running = yield* Ref.updateAndGet(inFlight, (count) => count + 1);

              yield* Ref.update(peak, (highest) => Math.max(highest, running));
              yield* Effect.sleep("1 second");
              yield* Ref.update(inFlight, (count) => count - 1);

              return shuffledResponse(requestTexts(request));
            }),
          ),
        ),
        Effect.fork,
      );

      yield* TestClock.adjust("3 seconds");

      const result = yield* Fiber.join(fiber);

      expect(result.vectors).toEqual(Array.map(channelTexts(10), vectorFor));
      expect(yield* Ref.get(peak)).toBe(4);
    }),
  );

  it.effect("returns no vectors without calling OpenRouter for empty input", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const result = yield* embedTexts({
        model: MODEL,
        texts: [],
        observability: OBSERVABILITY,
      }).pipe(
        Effect.provide(
          openRouterWith(() =>
            Ref.update(calls, (count) => count + 1).pipe(Effect.as(shuffledResponse([]))),
          ),
        ),
      );

      expect(result).toEqual({ vectors: [], model: MODEL, inputTokens: 0, costUsd: 0 });
      expect(yield* Ref.get(calls)).toBe(0);
    }),
  );

  it.effect("fails when OpenRouter returns fewer vectors than the batch", () =>
    Effect.gen(function* () {
      const exit = yield* embedTexts({
        model: MODEL,
        texts: channelTexts(3),
        observability: OBSERVABILITY,
      }).pipe(
        Effect.provide(
          openRouterWith((request) => {
            const response = shuffledResponse(requestTexts(request));

            return Effect.succeed({ ...response, data: Array.drop(response.data, 1) });
          }),
        ),
        Effect.exit,
      );

      expect(exit).toEqual(
        Exit.fail(new EmbeddingError({ message: "OpenRouter returned 2 embeddings for 3 texts" })),
      );
    }),
  );

  it.effect("retries a rate-limited batch and then succeeds", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);
      const rateLimited = Generated.ClientError(
        "TooManyRequestsResponse",
        { error: { code: 429, message: "Rate limit exceeded" } },
        errorResponse(429),
      );

      const fiber = yield* embedTexts({
        model: MODEL,
        texts: channelTexts(2),
        observability: OBSERVABILITY,
      }).pipe(
        Effect.provide(
          openRouterWith((request) =>
            Ref.updateAndGet(calls, (count) => count + 1).pipe(
              Effect.flatMap((call) =>
                call === 1
                  ? Effect.fail(rateLimited)
                  : Effect.succeed(shuffledResponse(requestTexts(request))),
              ),
            ),
          ),
        ),
        Effect.fork,
      );

      yield* TestClock.adjust("2 seconds");

      const result = yield* Fiber.join(fiber);

      expect(result.vectors).toEqual(Array.map(channelTexts(2), vectorFor));
      expect(yield* Ref.get(calls)).toBe(2);
    }),
  );

  it.effect("fails fast with the OpenRouter message on a non-transient error", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);
      const unauthorized = Generated.ClientError(
        "UnauthorizedResponse",
        { error: { code: 401, message: "No auth credentials found" } },
        errorResponse(401),
      );

      const exit = yield* embedTexts({
        model: MODEL,
        texts: channelTexts(2),
        observability: OBSERVABILITY,
      }).pipe(
        Effect.provide(
          openRouterWith(() =>
            Ref.update(calls, (count) => count + 1).pipe(
              Effect.zipRight(Effect.fail(unauthorized)),
            ),
          ),
        ),
        Effect.exit,
      );

      expect(exit).toEqual(
        Exit.fail(
          new EmbeddingError({
            message: `UnauthorizedResponse (401 POST ${EMBEDDINGS_URL}): No auth credentials found`,
          }),
        ),
      );
      expect(yield* Ref.get(calls)).toBe(1);
    }),
  );

  it.effect("reports every batch as an $ai_embedding event with its tokens and cost", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* embedTexts({
        model: MODEL,
        texts: channelTexts(4),
        dimensions: 512,
        batchSize: 3,
        observability: { spanName: "chat_import_grouping", properties: { import_id: "import-1" } },
      });

      const events = yield* posthog.getCapturedEvents;

      expect(Array.map(events, ({ event }) => event)).toEqual(["$ai_embedding", "$ai_embedding"]);
      expect(
        Array.sort(
          Array.map(events, ({ properties }) => Number(properties?.embedding_input_count)),
          Order.number,
        ),
      ).toEqual([1, 3]);
      expect(events[0]?.properties).toMatchObject({
        $ai_model: MODEL,
        $ai_provider: "openrouter",
        $ai_request_url: EMBEDDINGS_URL,
        $ai_span_name: "chat_import_grouping",
        $ai_total_cost_usd: 0.25,
        $ai_is_error: false,
        embedding_dimensions: 512,
        import_id: "import-1",
      });
      expect(events[0]?.properties).not.toHaveProperty("$ai_input");
    }).pipe(
      Effect.provide(
        observedOpenRouterWith((request) =>
          Effect.succeed(shuffledResponse(requestTexts(request))),
        ),
      ),
    ),
  );

  it.effect("reports a failed batch as an errored $ai_embedding event", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const exit = yield* embedTexts({
        model: MODEL,
        texts: channelTexts(2),
        observability: OBSERVABILITY,
      }).pipe(Effect.exit);
      const [event] = yield* posthog.getCapturedEvents;

      expect(Exit.isFailure(exit)).toBe(true);
      expect(event?.properties).toMatchObject({
        $ai_input_tokens: 0,
        $ai_is_error: true,
        $ai_error_type: "EmbeddingError",
        embedding_input_count: 2,
      });
    }).pipe(
      Effect.provide(
        observedOpenRouterWith(() =>
          Effect.fail(
            Generated.ClientError(
              "UnauthorizedResponse",
              { error: { code: 401, message: "No auth credentials found" } },
              errorResponse(401),
            ),
          ),
        ),
      ),
    ),
  );
});
