import { Redis, RedisOptions } from "ioredis";

let redisClient: Redis | null = null;

export const getRedisClient = (options?: RedisOptions | string) => {
  if (!redisClient) {
    redisClient = new Redis(options as unknown as RedisOptions);
  }

  return redisClient;
};

export { type RedisOptions } from "ioredis";
