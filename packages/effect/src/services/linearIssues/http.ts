import type { Headers } from "@effect/platform";
import { HttpClientResponse } from "@effect/platform";
import { Array, Clock, Effect, Option, Schema } from "effect";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";
import { LinearGraphQLErrors, linearGraphQLFailure } from "./errors";

const RATE_LIMIT_BUCKETS = ["requests", "endpoint-requests", "complexity"] as const;
const RATE_LIMIT_FALLBACK_MS = 30_000;
const LinearErrorResponse = Schema.Struct({ errors: Schema.optional(LinearGraphQLErrors) });

const rateLimitReset = (headers: Headers.Headers, now: number) => {
  const resets = Array.filterMap(RATE_LIMIT_BUCKETS, (bucket) => {
    const remaining = headers[`x-ratelimit-${bucket}-remaining`];
    const reset = Number(headers[`x-ratelimit-${bucket}-reset`]);

    return (!remaining || Number(remaining) <= 0) && Number.isSafeInteger(reset) && reset > now
      ? Option.some(reset)
      : Option.none();
  });
  const retryAfterTime = Option.fromNullable(headers["retry-after"]).pipe(
    Option.map((retryAfter) =>
      /^\d+(?:\.\d+)?$/.test(retryAfter) ? now + Number(retryAfter) * 1000 : Date.parse(retryAfter),
    ),
    Option.getOrElse(() => Number.NaN),
  );
  const reset = Math.max(...resets, Number.isSafeInteger(retryAfterTime) ? retryAfterTime : 0);

  return reset > now ? reset : now + RATE_LIMIT_FALLBACK_MS;
};

export const readLinearHttpResponse = Effect.fn("linearIssues.readHttpResponse")(function* (
  response: HttpClientResponse.HttpClientResponse,
) {
  if (response.status === 401)
    return yield* new ExternalReferenceDisconnected({
      message: "Linear access is unavailable; reconnect the workspace",
    });
  if (response.status === 403)
    return yield* new ExternalReferenceNotFound({
      message: "Issue was not found or is inaccessible",
    });
  if (response.status !== 400 && response.status !== 429 && response.status >= 300)
    return yield* new ExternalReferenceUnavailable({
      message: "Linear is temporarily unavailable",
    });

  const envelope = yield* HttpClientResponse.schemaBodyJson(LinearErrorResponse)(response).pipe(
    Effect.option,
  );
  const errors = Option.match(envelope, {
    onNone: () => [],
    onSome: (body) => body.errors ?? [],
  });
  const accessFailure = Array.some(
    errors,
    (error) =>
      error.extensions?.type === "authentication error" || error.extensions?.type === "forbidden",
  );

  if (accessFailure) return yield* linearGraphQLFailure(errors);

  if (
    response.status === 429 ||
    Array.some(errors, (error) => error.extensions?.code === "RATELIMITED")
  ) {
    const now = yield* Clock.currentTimeMillis;

    return yield* new ExternalReferenceRateLimited({
      message: "Linear is receiving too many requests. Try again shortly.",
      retryAt: rateLimitReset(response.headers, now),
    });
  }
  if (response.status < 200 || response.status >= 300)
    return yield* new ExternalReferenceUnavailable({
      message: "Linear is temporarily unavailable",
    });

  return response;
});
