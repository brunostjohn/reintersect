import { dev } from "@reintersect/effect/utils";
import Redis, { type ClusterOptions, type RedisOptions } from "ioredis";
import { env } from "@/env";

export const getRedisClient = (options?: RedisOptions | string | ClusterOptions) =>
  new Redis(options as unknown as RedisOptions);

export const createRedis = () =>
  getRedisClient(
    dev
      ? {
          host: "localhost",
          port: process.env.IN_PLAYWRIGHT ? 6377 : 6379,
          showFriendlyErrorStack: true,
          maxRetriesPerRequest: null,
        }
      : env.REDIS_URL,
  );
export const redis = createRedis();
