import type Redis from "ioredis";
import { Effect } from "effect";
import { redisPublishAllError, redisPublishError } from "./errors";

export const makeRedisPublisher = <A extends string | Buffer<ArrayBufferLike>>(
  channel: string,
  redis: Redis,
) => {
  const publish = Effect.fn("RedisClientService.publish")(function* (message: A) {
    return yield* Effect.tryPromise({
      try: () => redis.publish(channel, message),
      catch: (error) => redisPublishError("Failed to publish a Redis message.", error),
    });
  });

  const publishAll = Effect.fn("RedisClientService.publishAll")(function* (messages: Iterable<A>) {
    yield* Effect.forEach(messages, publish, { discard: true }).pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.fail(redisPublishAllError("Failed to publish all Redis messages.", error)),
      ),
    );

    return true;
  });

  return { publish, publishAll };
};
