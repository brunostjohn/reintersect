import { dev } from "@/dev";
import { ClusterOptions, RedisOptions, type Redis as RedisType } from "ioredis";
import { env } from "../env";
// stupid fucking otel
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;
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
