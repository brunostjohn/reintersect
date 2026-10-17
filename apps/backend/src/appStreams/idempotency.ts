import { createHash } from "node:crypto";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Option } from "effect";

const IDEMPOTENCY_TTL = Duration.days(1);

const idempotencyRedisKey = (streamId: string, idempotencyKey: string) =>
  `app-stream::idem::${streamId}::${createHash("sha256").update(idempotencyKey).digest("hex")}`;

export const findIdempotentResponse = Effect.fn("appStreams.findIdempotentResponse")(function* (
  streamId: string,
  idempotencyKey: Option.Option<string>,
) {
  const redis = yield* RedisClientService;

  if (Option.isNone(idempotencyKey)) return Option.none<string>();

  return yield* redis.get(idempotencyRedisKey(streamId, idempotencyKey.value)).pipe(
    Effect.map(Option.fromNullable),
    Effect.catchTag("RedisError", (cause) =>
      Effect.logWarning("Failed to read an app stream idempotency key", { cause, streamId }).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
  );
});

interface RememberIdempotentResponseOptions {
  readonly streamId: string;
  readonly idempotencyKey: Option.Option<string>;
  readonly body: string;
}

export const rememberIdempotentResponse = Effect.fn("appStreams.rememberIdempotentResponse")(
  function* ({ streamId, idempotencyKey, body }: RememberIdempotentResponseOptions) {
    const redis = yield* RedisClientService;

    yield* Effect.transposeMapOption(idempotencyKey, (key) =>
      redis.setIfAbsent(idempotencyRedisKey(streamId, key), body, IDEMPOTENCY_TTL),
    ).pipe(
      Effect.catchTag("RedisError", (cause) =>
        Effect.logWarning("Failed to remember an app stream idempotency key", {
          cause,
          streamId,
        }),
      ),
    );
  },
);
