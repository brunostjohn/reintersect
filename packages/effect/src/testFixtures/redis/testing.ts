import type { Scope } from "effect";
import type { RedisClientService } from "@/services/redis";
import type { RedisTest } from "./state";
import { Effect, Schema } from "effect";
import { RedisTestLayer } from "./layer";

export class RedisFixturePromiseError extends Schema.TaggedError<RedisFixturePromiseError>(
  "RedisFixturePromiseError",
)("RedisFixturePromiseError", { message: Schema.String }) {}

export const runRedisConnectionCommand = Effect.fn("redis.fixture.test.runCommand")(function* <A>(
  command: () => Promise<A>,
) {
  return yield* Effect.tryPromise({
    try: command,
    catch: (error) =>
      new RedisFixturePromiseError({
        message: error instanceof Error ? error.message : "The Redis command failed.",
      }),
  });
});

export const redisFixtureTest = Effect.fn("redis.fixture.test.provide")(
  <A, E>(effect: Effect.Effect<A, E, RedisClientService | RedisTest | Scope.Scope>) =>
    effect.pipe(Effect.provide(RedisTestLayer), Effect.scoped),
);
