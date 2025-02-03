import { getPrismaClient } from "@reintersect/database";
import { getRedisClient } from "@reintersect/redis";
import { env } from "./env";

export const db = getPrismaClient(env.DATABASE_URL);
export const redis = getRedisClient({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  lazyConnect: true,
});
