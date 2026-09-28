import type { RedisClient as BunRedisClient } from "bun";
import type { RedisError } from "#errors/index";
import { Effect, Option } from "effect";

interface RuntimeFallbackOptions<A> {
  readonly bun: Option.Option<BunRedisClient>;
  readonly io: Effect.Effect<A, RedisError>;
  readonly runtime: (redis: BunRedisClient) => Effect.Effect<A, RedisError>;
}

export const withRuntimeFallback = <A>({ bun, io, runtime }: RuntimeFallbackOptions<A>) =>
  Option.match(bun, {
    onNone: () => io,
    onSome: (redis) =>
      runtime(redis).pipe(
        Effect.catchTag("RedisError", (error) =>
          Effect.logWarning("The runtime Redis client failed; retrying through ioredis", {
            cause: error.cause._tag,
          }).pipe(Effect.andThen(io)),
        ),
      ),
  });
