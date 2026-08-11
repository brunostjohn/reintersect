import { ConfigProvider, Context, Effect, Layer } from "effect";
import { inject } from "vitest";
import { RedisClientService } from "#services/redis";
import { RedisClientTestLayer } from "./client";
import { RedisFixtureStateLayer, RedisTestLive } from "./state";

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

const RedisContainerConfigLayer = Layer.suspend(() =>
  Layer.setConfigProvider(ConfigProvider.fromMap(new Map([["REDIS_URL", workerRedisUrl()]]))),
);

export const RedisTestLayer = Layer.merge(RedisTestLive, RedisClientTestLayer).pipe(
  Layer.provide(RedisFixtureStateLayer),
);

export const RedisContainerTestLayer = RedisClientService.Default.pipe(
  Layer.provide(RedisContainerConfigLayer),
  Layer.tap((context) =>
    Effect.tryPromise(() => Context.get(context, RedisClientService).getConnection.flushdb()).pipe(
      Effect.orDie,
    ),
  ),
);
