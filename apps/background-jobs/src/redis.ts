import { dev } from "@reintersect/effect/utils";
import Redis, { type ClusterOptions, type RedisOptions } from "ioredis";
import { env } from "#env";

export const getRedisClient = (options?: RedisOptions | string | ClusterOptions) =>
  new Redis(options as unknown as RedisOptions);

export const createRedis = () =>
  dev
    ? new Redis(env.REDIS_URL, {
        showFriendlyErrorStack: true,
        maxRetriesPerRequest: null,
      })
    : getRedisClient(env.REDIS_URL);
export const redis = createRedis();
