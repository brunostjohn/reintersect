import { type Headers as EffectHeaders, HttpServerRequest } from "@effect/platform";
import { GenericError } from "@reintersect/effect/errors";
import { Effect, Option } from "effect";

const effectHeadersToNormalHeaders = (headers: EffectHeaders.Headers | Headers) => {
  if (headers instanceof Headers) {
    return headers;
  }

  const record = headers as Record<string, string>;
  const normalHeaders = new Headers(record);
  return normalHeaders;
};

export const extractHeaders = Effect.fn("utils.extractHeaders")(function* (
  headersMaybe?: EffectHeaders.Headers,
) {
  const req = yield* Effect.serviceOption(HttpServerRequest.HttpServerRequest).pipe(
    Effect.andThen((r) =>
      r.pipe(
        Option.map((request) => ({ headers: request.headers })),
        Option.getOrElse(() => ({
          headers: headersMaybe ? effectHeadersToNormalHeaders(headersMaybe) : null,
        })),
      ),
    ),
  );

  const { headers } = req;

  if (!headers) {
    return yield* new GenericError({ message: "Failed to get headers" });
  }

  const normalized = effectHeadersToNormalHeaders(headers);

  if (!normalized.has("cookie")) {
    const authorization = normalized.get("authorization");
    if (authorization?.startsWith("Bearer ")) {
      normalized.set("cookie", authorization.slice("Bearer ".length));
    }
  }

  return normalized;
});
