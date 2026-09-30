import { Duration, Effect, Option, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { redisDeleteError, redisGetError, redisSetError } from "#services/redis/errors";
import { PUBLIC_RECAP_PATHS_TTL } from "./publicRecapKeys";

interface ReadPublicCacheOptions<A> {
  readonly key: string;
  readonly schema: Schema.Schema<A, string>;
}

export const readPublicCache = Effect.fn("calls.publicCache.read")(function* <A>({
  key,
  schema,
}: ReadPublicCacheOptions<A>) {
  const redis = yield* RedisClientService;

  const cached = yield* redis.get(key).pipe(
    Effect.map(Option.fromNullable),
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Reading the public page cache failed", { cause: error }).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
  );

  return yield* Option.match(cached, {
    onNone: () => Effect.succeed(Option.none<A>()),
    onSome: (json) =>
      Schema.decode(schema)(json).pipe(
        Effect.map(Option.some),
        Effect.catchTag("ParseError", () =>
          Effect.logWarning("Discarded an unreadable public page cache entry").pipe(
            Effect.as(Option.none<A>()),
          ),
        ),
      ),
  });
});

interface WritePublicCacheOptions {
  readonly key: string;
  readonly json: string;
  readonly ttl: Duration.Duration;
}

export const writePublicCache = Effect.fn("calls.publicCache.write")(function* ({
  key,
  json,
  ttl,
}: WritePublicCacheOptions) {
  const redis = yield* RedisClientService;

  yield* redis
    .set(key, json, { expire: ttl })
    .pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Writing the public page cache failed", { cause: error }),
      ),
    );
});

interface PublicTokenSetOptions {
  readonly key: string;
  readonly token: string;
}

export const trackPublicToken = Effect.fn("calls.publicCache.trackToken")(function* ({
  key,
  token,
}: PublicTokenSetOptions) {
  const redis = yield* RedisClientService;

  const seconds = Math.ceil(Duration.toSeconds(PUBLIC_RECAP_PATHS_TTL));

  yield* Effect.tryPromise({
    try: () => redis.getConnection.multi().sadd(key, token).expire(key, seconds).exec(),
    catch: (error) => redisSetError("Failed to track a public page path.", error),
  }).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Tracking a public page path failed", { cause: error }),
    ),
  );
});

export const trackedPublicTokens = Effect.fn("calls.publicCache.trackedTokens")(function* (
  key: string,
) {
  const redis = yield* RedisClientService;

  return yield* Effect.tryPromise({
    try: () => redis.getConnection.smembers(key),
    catch: (error) => redisGetError("Failed to read the tracked public page paths.", error),
  });
});

export const forgetPublicToken = Effect.fn("calls.publicCache.forgetToken")(function* ({
  key,
  token,
}: PublicTokenSetOptions) {
  const redis = yield* RedisClientService;

  yield* Effect.tryPromise({
    try: () => redis.getConnection.srem(key, token),
    catch: (error) => redisDeleteError("Failed to forget a public page path.", error),
  });
});
