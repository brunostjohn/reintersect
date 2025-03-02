import { Redis, RedisOptions } from "ioredis";

export const getRedisClient = (options?: RedisOptions | string) =>
  new Redis(options as unknown as RedisOptions);

export { type RedisOptions } from "ioredis";
