import { RateLimiter } from "@effect/experimental";
import { REINTERSECT_APP_INVOCATION_UPDATE_INTERVAL } from "@reintersect/api/apps";
import { AppInvocationUpdateRateLimitedError } from "@reintersect/effect/services";
import { Duration, Effect, Option } from "effect";

const APP_ANSWER_MIRROR_INTERVAL = Duration.seconds(3);

export const paceInvocationUpdate = Effect.fn("appInvocations.paceUpdate")(function* (
  invocationId: string,
) {
  const limiter = yield* RateLimiter.RateLimiter;

  yield* limiter
    .consume({
      key: `app-invocation-update:${invocationId}`,
      limit: 1,
      window: REINTERSECT_APP_INVOCATION_UPDATE_INTERVAL,
      onExceeded: "fail",
      algorithm: "fixed-window",
    })
    .pipe(
      Effect.catchTag("RateLimiterError", (failure) =>
        failure.reason === "Exceeded"
          ? Effect.fail(
              new AppInvocationUpdateRateLimitedError({
                invocationId,
                retryAfterMs: Math.ceil(Duration.toMillis(failure.retryAfter)),
              }),
            )
          : Effect.logWarning("Pacing an app invocation update failed; letting it through", {
              invocationId,
            }),
      ),
    );
});

export const answerMirrorDelay = Effect.fn("appInvocations.mirrorGate")(function* (
  messageId: string,
) {
  const limiter = yield* RateLimiter.RateLimiter;

  return yield* limiter
    .consume({
      key: `app-answer-mirror:${messageId}`,
      limit: 1,
      window: APP_ANSWER_MIRROR_INTERVAL,
      onExceeded: "fail",
      algorithm: "fixed-window",
    })
    .pipe(
      Effect.as(Option.none<number>()),
      Effect.catchTag("RateLimiterError", (failure) =>
        Effect.succeed(
          failure.reason === "Exceeded"
            ? Option.some(Math.ceil(Duration.toMillis(failure.retryAfter)))
            : Option.none<number>(),
        ),
      ),
    );
});
