import type { Duration } from "effect";
import { RateLimiter } from "@effect/experimental";
import {
  ReintersectApiRateLimitExceededError,
  ReintersectApiServiceUnavailableError,
} from "@reintersect/api/errors";
import { Effect } from "effect";
import { reintersectApiErrorFields } from "#public/errors";

export interface ConsumeTokenBudgetOptions {
  readonly key: string;
  readonly limit: number;
  readonly window: Duration.DurationInput;
  readonly message: string;
  readonly unavailableMessage: string;
}

export const consumeTokenBudget = Effect.fn("reintersectApi.consumeTokenBudget")(function* ({
  key,
  limit,
  window,
  message,
  unavailableMessage,
}: ConsumeTokenBudgetOptions) {
  const limiter = yield* RateLimiter.RateLimiter;

  yield* limiter
    .consume({ key, limit, window, tokens: 1, onExceeded: "fail", algorithm: "fixed-window" })
    .pipe(
      Effect.catchTag("RateLimiterError", ({ reason }) =>
        Effect.fail(
          reason === "Exceeded"
            ? new ReintersectApiRateLimitExceededError(reintersectApiErrorFields(message))
            : new ReintersectApiServiceUnavailableError(
                reintersectApiErrorFields(unavailableMessage),
              ),
        ),
      ),
    );
});
