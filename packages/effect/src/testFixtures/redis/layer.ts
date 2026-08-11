import { ConfigProvider, Context, Effect, Layer } from "effect";
import { inject } from "vitest";
import { RedisClientService } from "#services/redis";

declare module "vitest" {
  export interface ProvidedContext {
    redisUrl: string;
  }
}

const workerRedisUrl = () => {
  const url = new URL(inject("redisUrl"));
  const database = Number(process.env.VITEST_POOL_ID ?? "1") - 1;
  url.pathname = `/${database}`;
  return url.toString();
};

const RedisConfigLayer = Layer.suspend(() =>
  Layer.setConfigProvider(ConfigProvider.fromMap(new Map([["REDIS_URL", workerRedisUrl()]]))),
);

export const RedisTestLayer = RedisClientService.Default.pipe(
  Layer.provide(RedisConfigLayer),
  Layer.tap((context) =>
    Effect.tryPromise(() => Context.get(context, RedisClientService).getConnection.flushdb()).pipe(
      Effect.orDie,
    ),
  ),
);
