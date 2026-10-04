import { RateLimiter } from "@effect/experimental";
import { RateLimitError } from "@reintersect/effect/errors";
import { type Duration, Effect, Match } from "effect";
import { serviceUnavailable } from "./serviceUnavailable";

const CONNECT_RATE_LIMIT_MESSAGE = "Too many requests, try again shortly";

export interface ConsumeConnectBudgetOptions {
  readonly key: string;
  readonly limit: number;
  readonly window: Duration.Duration;
}

export const consumeConnectBudget = Effect.fn("connect.rateLimit")(function* ({
  key,
  limit,
  window,
}: ConsumeConnectBudgetOptions) {
  const ratelimiter = yield* RateLimiter.RateLimiter;

  yield* ratelimiter
    .consume({ key, limit, window, tokens: 1, onExceeded: "fail", algorithm: "token-bucket" })
    .pipe(
      Effect.catchTag("RateLimiterError", (error) =>
        Match.value(error).pipe(
          Match.when({ reason: "Exceeded" }, () =>
            Effect.fail(new RateLimitError({ message: CONNECT_RATE_LIMIT_MESSAGE })),
          ),
          Match.when(
            { reason: "StoreError" },
            serviceUnavailable("Connect rate limiting is unavailable"),
          ),
          Match.exhaustive,
        ),
      ),
    );
});
