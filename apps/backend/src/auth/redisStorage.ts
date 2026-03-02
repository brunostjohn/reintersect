import { startSpan } from "@sentry/bun";
import { bunRedis as redis } from "../db";

export const secondaryStorage = {
  get: async (key: string) =>
    startSpan({ op: "auth.redisStorage.get", name: "get" }, async () => {
      const redisKey = `reintersect::bauth::${key}`;
      const value = await redis.get(redisKey);
      return value || null;
    }),
  set: async (key: string, value: string, ttl?: number) =>
    startSpan({ op: "auth.redisStorage.set", name: "set" }, async () => {
      const redisKey = `reintersect::bauth::${key}`;
      if (ttl) await redis.set(redisKey, value, "EX", ttl);
      else await redis.set(redisKey, value);
    }),
  delete: async (key: string) =>
    startSpan({ op: "auth.redisStorage.delete", name: "delete" }, async () => {
      const redisKey = `reintersect::bauth::${key}`;
      await redis.del(redisKey);
    }),
};
