import { getPrismaClient } from "@reintersect/database";
import { getRedisClient } from "@reintersect/redis";
import { env } from "./env";

export const db = getPrismaClient(env.DATABASE_URL);
export const createRedis = () => getRedisClient(env.REDIS_URL);
export const redis = getRedisClient(env.REDIS_URL);
