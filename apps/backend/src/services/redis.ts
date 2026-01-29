import { Effect, Redacted, Config } from "effect";
import { type Redis as RedisType } from "ioredis";
// stupid fucking otel
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;

export class RedisClientService extends Effect.Service<RedisClientService>()(
  "@reintersect/backend/redis/RedisClientService",
  {
    effect: Effect.gen(function* () {
      const backendRedis = yield* Config.redacted("REDIS_URL");

      const redis = yield* Effect.sync(
        () =>
          new Redis(Redacted.value(backendRedis), {
            showFriendlyErrorStack: true,
            maxRetriesPerRequest: null,
          })
      );

      return {
        getConnection: redis,
      };
    }),
  }
) {}
