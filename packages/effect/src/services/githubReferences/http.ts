import { HttpClientResponse } from "@effect/platform";
import { Clock, Effect, Schema } from "effect";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";

export const readGithubReferenceResponse = Effect.fn("GithubReferences.readResponse")(function* (
  response: HttpClientResponse.HttpClientResponse,
) {
  if (response.status === 401)
    return yield* new ExternalReferenceDisconnected({
      message: "Reconnect GitHub to this workspace",
    });

  const secondaryLimit = yield* response.status === 403 &&
  response.headers["x-ratelimit-remaining"] !== "0" &&
  response.headers["retry-after"] === undefined
    ? HttpClientResponse.schemaBodyJson(Schema.Struct({ message: Schema.String }))(response).pipe(
        Effect.map((body) =>
          /secondary rate limit|rate limit exceeded|abuse detection/i.test(body.message),
        ),
        Effect.catchTags({
          ParseError: () => Effect.succeed(false),
          ResponseError: () => Effect.succeed(false),
        }),
      )
    : Effect.succeed(false);

  if (
    response.status === 429 ||
    secondaryLimit ||
    (response.status === 403 &&
      (response.headers["x-ratelimit-remaining"] === "0" ||
        response.headers["retry-after"] !== undefined))
  ) {
    const now = yield* Clock.currentTimeMillis;
    const reset =
      response.headers["x-ratelimit-remaining"] === "0"
        ? Number(response.headers["x-ratelimit-reset"]) * 1000
        : Number.NaN;
    const retryAfter = response.headers["retry-after"] ?? "";
    const retryAt = /^\d+(?:\.\d+)?$/.test(retryAfter)
      ? now + Number(retryAfter) * 1000
      : Date.parse(retryAfter);
    const candidates = [reset, retryAt].filter(
      (value) => Number.isSafeInteger(value) && value > now,
    );

    return yield* new ExternalReferenceRateLimited({
      message: "GitHub is receiving too many requests. Try again shortly.",
      retryAt: Math.max(now + 60_000, ...candidates),
    });
  }
  if ([403, 404, 410].includes(response.status))
    return yield* new ExternalReferenceNotFound({
      message: "Reference was not found or is inaccessible",
    });
  if (response.status < 200 || response.status >= 300)
    return yield* new ExternalReferenceUnavailable({
      message: "GitHub is temporarily unavailable",
    });

  return response;
});
