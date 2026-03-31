import { Effect, Option, Schema } from "effect";
import { RedisError, RedisGetCause } from "@/errors/redis";
import { RedisClientService } from "@/services/redis";

const CREATED_TOKEN_STREAM = Schema.Literal("created-token-stream");
const COMPLETED_TOKEN_STREAM = Schema.Literal("completed-token-stream");

const createWaitToken = Effect.fn("createWaitToken")(function* (
  key: string,
  readonly = true,
  exists = false,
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
            CREATED_TOKEN_STREAM.literals[0],
          ),
        catch: (error) =>
          new RedisError({
            cause: new RedisGetCause({
              originalError: Option.some(error),
              message: "Failed to read stream",
            }),
          }),
      });
    }).pipe(Effect.withSpan("waitToken.wait")),
    complete: readonly
      ? Effect.succeed(void 0)
      : Effect.gen(function* () {
          const redis = yield* RedisClientService;
          yield* Effect.tryPromise({
            try: async () =>
              await redis.getConnection.xadd(key, COMPLETED_TOKEN_STREAM.literals[0]),
            catch: (error) =>
              new RedisError({
                cause: new RedisGetCause({
                  originalError: Option.some(error),
                  message: "Failed to add completed token",
                }),
              }),
          });
          yield* Effect.tryPromise({
            try: async () => await redis.getConnection.set(`${key}-completed`, "1", "EX", 60 * 60),
            catch: (error) =>
              new RedisError({
                cause: new RedisGetCause({
                  originalError: Option.some(error),
                  message: "Failed to set completed token",
                }),
              }),
          });
          yield* Effect.tryPromise({
            try: async () => await redis.getConnection.del(key),
            catch: (error) =>
              new RedisError({
                cause: new RedisGetCause({
                  originalError: Option.some(error),
                  message: "Failed to delete token",
                }),
              }),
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
            catch: (error) =>
              new RedisError({
                cause: new RedisGetCause({
                  originalError: Option.some(error),
                  message: "Failed to add created token",
                }),
              }),
          });

          return yield* createWaitToken(key, false, true);
        }),
        get: Effect.fn("waitTokens.get")(function* (key: string) {
          const connection = redis.getConnection;
          const completed = yield* Effect.tryPromise({
            try: async () => await connection.get(`${key}-completed`),
            catch: (error) =>
              new RedisError({
                cause: new RedisGetCause({
                  originalError: Option.some(error),
                  message: "Failed to get completed token",
                }),
              }),
          });
          const exists = yield* Effect.tryPromise({
            try: async () => await connection.exists(key),
            catch: (error) =>
              new RedisError({
                cause: new RedisGetCause({
                  originalError: Option.some(error),
                  message: "Failed to check if token exists",
                }),
              }),
          });
          return completed || !exists
            ? yield* createWaitToken(key, true, false)
            : yield* createWaitToken(key, true, true);
        }),
      };
    }),
  },
) {}
