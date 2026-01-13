import { Effect, Data, Schema } from "effect";
import { RedisClientService } from "./redis";

export class RedisError extends Data.TaggedError("RedisError")<{
  readonly originalError: unknown;
}> {}

const CREATED_TOKEN_STREAM = Schema.Literal("created-token-stream");
const COMPLETED_TOKEN_STREAM = Schema.Literal("completed-token-stream");

const createWaitToken = Effect.fn("createWaitToken")(function* (
  key: string,
  readonly = true,
  exists = false
) {
  const redis = yield* RedisClientService;

  if (!exists) {
    return {
      key,
      readonly,
      wait: Effect.gen(function* () {
        yield* Effect.succeed(void 0);
      }).pipe(Effect.withSpan("waitToken.wait")),
      complete: Effect.succeed(void 0),
    };
  }

  return {
    key,
    readonly,
    wait: Effect.gen(function* () {
      yield* Effect.tryPromise({
        try: async () =>
          await redis.getConnection.xread(
            "BLOCK",
            "0",
            "STREAMS",
            key,
            CREATED_TOKEN_STREAM.literals[0]
          ),
        catch: (error) => new RedisError({ originalError: error }),
      });
    }).pipe(Effect.withSpan("waitToken.wait")),
    complete: readonly
      ? Effect.succeed(void 0)
      : Effect.gen(function* () {
          const redis = yield* RedisClientService;
          yield* Effect.tryPromise({
            try: async () =>
              await redis.getConnection.xadd(key, COMPLETED_TOKEN_STREAM.literals[0]),
            catch: (error) => new RedisError({ originalError: error }),
          });
          yield* Effect.tryPromise({
            try: async () => await redis.getConnection.set(`${key}-completed`, "1", "EX", 60 * 60),
            catch: (error) => new RedisError({ originalError: error }),
          });
          yield* Effect.tryPromise({
            try: async () => await redis.getConnection.del(key),
            catch: (error) => new RedisError({ originalError: error }),
          });
        }).pipe(Effect.withSpan("waitToken.complete")),
  };
});

export class WaitTokens extends Effect.Service<WaitTokens>()(
  "@reintersect/backend/waitTokens/WaitTokens",
  {
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      return {
        create: Effect.fn("waitTokens.create")(function* (key: string) {
          const connection = redis.getConnection;
          yield* Effect.tryPromise({
            try: async () => await connection.xadd(key, CREATED_TOKEN_STREAM.literals[0]),
            catch: (error) => new RedisError({ originalError: error }),
          });

          return yield* createWaitToken(key, false, true);
        }),
        get: Effect.fn("waitTokens.get")(function* (key: string) {
          const connection = redis.getConnection;
          const completed = yield* Effect.tryPromise({
            try: async () => await connection.get(`${key}-completed`),
            catch: (error) => new RedisError({ originalError: error }),
          });
          const exists = yield* Effect.tryPromise({
            try: async () => await connection.exists(key),
            catch: (error) => new RedisError({ originalError: error }),
          });
          return completed || !exists
            ? yield* createWaitToken(key, true, false)
            : yield* createWaitToken(key, true, true);
        }),
      };
    }),
  }
) {}
