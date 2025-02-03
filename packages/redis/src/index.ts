import { Redis, RedisOptions } from "ioredis";

let redisClient: Redis | null = null;

export const getRedisClient = (options?: RedisOptions) => {
  if (!redisClient) {
    redisClient = new Redis(options!);
  }

  return redisClient;
};

export { type RedisOptions } from "ioredis";
