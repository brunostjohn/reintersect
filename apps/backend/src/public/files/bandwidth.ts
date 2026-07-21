import type { ConsumeFileBandwidthOptions } from "@/public/types";
import { RateLimiter } from "@effect/experimental";
import {
  ReintersectApiRateLimitExceededError,
  ReintersectApiServiceUnavailableError,
} from "@reintersect/api/errors";
import { Duration, Effect, Match } from "effect";
import { reintersectApiErrorFields } from "@/public/errors";
import { FILE_BANDWIDTH_LIMIT, fileBandwidthKey } from "@/utils/fileBandwidth";

export const consumeFileBandwidth = Effect.fn("reintersectApi.files.consumeBandwidth")(function* ({
  bytes,
  operation,
  principal,
}: ConsumeFileBandwidthOptions) {
  const rateLimiter = yield* RateLimiter.RateLimiter;

  yield* rateLimiter
    .consume({
      algorithm: "token-bucket",
      key: fileBandwidthKey(operation, principal.memberId),
      limit: FILE_BANDWIDTH_LIMIT,
      onExceeded: "fail",
      tokens: bytes,
      window: Duration.hours(1),
    })
    .pipe(
      Effect.catchTag("RateLimiterError", (error) =>
        Match.value(error).pipe(
          Match.when({ reason: "Exceeded" }, () =>
            Effect.fail(
              new ReintersectApiRateLimitExceededError(
                reintersectApiErrorFields(`The hourly file ${operation} limit was exceeded.`),
              ),
            ),
          ),
          Match.when({ reason: "StoreError" }, () =>
            Effect.fail(
              new ReintersectApiServiceUnavailableError(
                reintersectApiErrorFields("The file bandwidth service is unavailable."),
              ),
            ),
          ),
          Match.exhaustive,
        ),
      ),
    );
});
