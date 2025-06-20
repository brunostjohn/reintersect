import { redis } from "../db";

export const secondaryStorage = {
  get: async (key: string) => {
    const value = await redis.get(`reintersect::bauth::${key}`);
    return value || null;
  },
  set: async (key: string, value: string, ttl?: number) => {
    if (ttl) await redis.set(`reintersect::bauth::${key}`, value, "EX", ttl);
    else await redis.set(`reintersect::bauth::${key}`, value);
  },
  delete: async (key: string) => {
    await redis.del(`reintersect::bauth::${key}`);
  },
};
