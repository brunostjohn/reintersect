import type { GifSearchOptions, GifShareOptions } from "./types";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Effect, Predicate, Schema } from "effect";
import { GifUnavailable, KlipyPage } from "./types";

const KLIPY_URL = "https://api.klipy.com/api/v1";

export const KLIPY_API_KEY = process.env.EXPO_PUBLIC_KLIPY_API_KEY ?? "";

export const isKlipyRequest = (url: unknown) =>
  Predicate.isString(url) && url.startsWith("https://api.klipy.com/");

export const searchGifs = Effect.fn("gifs.search")(function* (options: GifSearchOptions) {
  const client = (yield* HttpClient.HttpClient).pipe(
    HttpClient.filterStatusOk,
    HttpClient.withTracerDisabledWhen(() => true),
  );

  if (!options.apiKey) return yield* new GifUnavailable();

  const query = options.query.trim();
  const request = HttpClientRequest.get(
    `${KLIPY_URL}/${encodeURIComponent(options.apiKey)}/gifs/${query ? "search" : "trending"}`,
  ).pipe(
    HttpClientRequest.setUrlParams({
      page: options.page,
      per_page: 24,
      format_filter: "gif",
      content_filter: "high",
      ...(query ? { q: query } : {}),
    }),
  );

  return yield* client.execute(request).pipe(
    Effect.flatMap(HttpClientResponse.schemaBodyJson(KlipyPage)),
    Effect.map((response) => response.data),
    Effect.catchTags({
      RequestError: () => Effect.fail(new GifUnavailable()),
      ResponseError: () => Effect.fail(new GifUnavailable()),
      ParseError: () => Effect.fail(new GifUnavailable()),
    }),
  );
});

export const registerGifShare = Effect.fn("gifs.share")(function* (options: GifShareOptions) {
  const client = (yield* HttpClient.HttpClient).pipe(
    HttpClient.filterStatusOk,
    HttpClient.withTracerDisabledWhen(() => true),
  );

  const request = HttpClientRequest.post(
    `${KLIPY_URL}/${encodeURIComponent(options.apiKey)}/gifs/share/${encodeURIComponent(options.slug)}`,
  ).pipe(HttpClientRequest.bodyJson({ q: options.query.trim() }));

  return yield* request.pipe(
    Effect.flatMap(client.execute),
    Effect.flatMap(
      HttpClientResponse.schemaBodyJson(Schema.Struct({ result: Schema.Literal(true) })),
    ),
    Effect.asVoid,
    Effect.catchAll(() => Effect.void),
  );
});
