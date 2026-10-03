import { Generated, OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Exit, Fiber, Layer, Order, Ref, Schema, TestClock } from "effect";
import { EmbeddingError, embedTexts } from "#ai/embeddings";

const MODEL = "voyageai/voyage-4-lite";
const OBSERVABILITY = { spanName: "slack_import_grouping" };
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

const openRouterWith = (createEmbeddings: CreateEmbeddings) =>
  Layer.succeed(OpenRouterClient.OpenRouterClient, { client: { createEmbeddings } } as never);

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
});
