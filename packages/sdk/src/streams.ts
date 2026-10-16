import type { ReintersectStreamErrorResponse } from "@reintersect/api";
import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type {
  ReintersectResolvedStreamOptions,
  ReintersectStreamOptions,
  ReintersectStreamPostInput,
  ReintersectStreamService,
} from "./types";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  type HttpClientResponse,
} from "@effect/platform";
import {
  ReintersectStreamErrorResponseSchema,
  ReintersectStreamEventResponseSchema,
} from "@reintersect/api";
import { Effect, Either, Layer, Match, Schema } from "effect";
import { resolveReintersectStreamOptions } from "./clientConfig";
import {
  ReintersectSdkInvalidResponseError,
  ReintersectSdkNetworkError,
  ReintersectStreamInvalidPayloadError,
  ReintersectStreamInvalidTokenError,
  ReintersectStreamPayloadTooLargeError,
  ReintersectStreamRateLimitedError,
  ReintersectStreamRevokedError,
  reintersectSdkErrorFields,
} from "./errors";
import { prepareStreamPayload } from "./streamPayload";
import { DEFAULT_REQUEST_TIMEOUT_MILLISECONDS, withReintersectTimeout } from "./transport";

const decodeAccepted = Schema.decode(Schema.parseJson(ReintersectStreamEventResponseSchema));
const decodeRejected = Schema.decode(Schema.parseJson(ReintersectStreamErrorResponseSchema));

const invalidResponse = (status: number) =>
  new ReintersectSdkInvalidResponseError({
    ...reintersectSdkErrorFields(`Reintersect returned the unexpected status ${status}.`),
    reason: "unexpected-status",
    status,
  });

const invalidBody = (status: number) =>
  new ReintersectSdkInvalidResponseError({
    ...reintersectSdkErrorFields("Reintersect returned an invalid response body."),
    reason: "invalid-body",
    status,
  });

const rejection = (failure: ReintersectStreamErrorResponse) => {
  const fields = reintersectSdkErrorFields(failure.message);
  return Match.value(failure.error).pipe(
    Match.when("invalid_payload", () => new ReintersectStreamInvalidPayloadError(fields)),
    Match.when("invalid_token", () => new ReintersectStreamInvalidTokenError(fields)),
    Match.when("payload_too_large", () => new ReintersectStreamPayloadTooLargeError(fields)),
    Match.when(
      "rate_limited",
      () =>
        new ReintersectStreamRateLimitedError({
          ...fields,
          retryAfterSeconds: failure.retry_after_seconds,
        }),
    ),
    Match.when("stream_revoked", () => new ReintersectStreamRevokedError(fields)),
    Match.exhaustive,
  );
};

const transportFailure = (url: string, error: HttpClientError.HttpClientError) =>
  error._tag === "RequestError" && error.reason === "Transport"
    ? new ReintersectSdkNetworkError({
        ...reintersectSdkErrorFields("The request could not reach Reintersect."),
        method: "POST",
        url: new URL(url).origin,
      })
    : new ReintersectSdkInvalidResponseError({
        ...reintersectSdkErrorFields("The SDK could not send the stream event."),
        reason: "request-encoding",
      });

const readStreamResponse = Effect.fn("ReintersectStream.readResponse")(function* (
  response: HttpClientResponse.HttpClientResponse,
) {
  const text = yield* response.text.pipe(
    Effect.catchTag("ResponseError", () => Effect.fail(invalidBody(response.status))),
  );

  if (response.status >= 200 && response.status < 300) {
    return yield* decodeAccepted(text).pipe(
      Effect.catchTag("ParseError", () => Effect.fail(invalidBody(response.status))),
    );
  }

  const failure = yield* decodeRejected(text).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(invalidResponse(response.status))),
  );
  return yield* rejection(failure);
});

interface StreamTarget {
  readonly url: string;
  readonly family: ReintersectRenderFamily;
}

const postStreamEvent = Effect.fn("ReintersectStream.post")(function* (
  { family, url }: StreamTarget,
  input: ReintersectStreamPostInput,
) {
  const client = HttpClient.withTracerDisabledWhen(yield* HttpClient.HttpClient, () => true);

  const payload = yield* prepareStreamPayload(input, family);
  const request = HttpClientRequest.post(url).pipe(
    HttpClientRequest.setHeader("x-reintersect-product", "sdk"),
    HttpClientRequest.bodyUnsafeJson(payload),
  );

  return yield* withReintersectTimeout(
    client.execute(request).pipe(
      Effect.catchIf(HttpClientError.isHttpClientError, (error) =>
        Effect.fail(transportFailure(url, error)),
      ),
      Effect.flatMap(readStreamResponse),
    ),
    "stream.post",
    DEFAULT_REQUEST_TIMEOUT_MILLISECONDS,
  );
});

const makeStreamService = (
  options: ReintersectResolvedStreamOptions,
  family: ReintersectRenderFamily,
) => {
  const httpClientLayer = FetchHttpClient.layer.pipe(
    Layer.provide(Layer.succeed(FetchHttpClient.Fetch, options.fetch)),
  );
  return {
    post: (input) =>
      postStreamEvent({ family, url: options.url }, input).pipe(Effect.provide(httpClientLayer)),
  } satisfies ReintersectStreamService;
};

export const makeReintersectStream = (
  options: ReintersectStreamOptions,
  family: ReintersectRenderFamily,
) =>
  Either.map(resolveReintersectStreamOptions(options), (resolved) =>
    makeStreamService(resolved, family),
  );

const make = (options: ReintersectStreamOptions) => makeReintersectStream(options, "effect");

/** Constructors for the Effect-native app stream client. */
export interface ReintersectStream {
  /**
   * Builds a client for one app stream URL. No API key is needed: the URL is the credential.
   * The result is an `Either`, so it can be yielded inside `Effect.gen`.
   *
   * @example
   * ```ts
   * const program = Effect.gen(function* () {
   *   const stream = yield* ReintersectStream.make({ url: streamUrl });
   *
   *   return yield* stream.post({ markdown: "Deploy finished.", threadKey: "deploy:web" });
   * });
   * ```
   */
  readonly make: typeof make;
}

/** Constructors for the Effect-native app stream client. */
export const ReintersectStream: ReintersectStream = { make };
