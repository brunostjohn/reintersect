import { redis } from "../db";

export const secondaryStorage = {
  get: async (key: string) => {
    const value = await redis.get(key);
    return value || null;
  },
  set: async (key: string, value: string, ttl?: number) => {
    if (ttl) await redis.set(key, value, "EX", ttl);
    else await redis.set(key, value);
  },
  delete: async (key: string) => {
    await redis.del(key);
  },
};
