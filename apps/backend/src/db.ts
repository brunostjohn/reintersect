import type { ClusterOptions, RedisOptions, Redis as RedisType } from "ioredis";
import { RedisClient as BunRedisClient } from "bun";
import { PrismaPg } from "@prisma/adapter-pg";
import { type DefaultArgs, type GlobalOmitConfig, PrismaClient } from "@reintersect/database";
import { type Logger, relations } from "@reintersect/database/drizzle";
import { drizzlePg } from "@reintersect/database/drizzle/pg";
import { dev } from "@reintersect/effect/utils";
import { Pool } from "pg";
import { env } from "@/env";

// stupid fucking otel
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;
export const getRedisClient = (options?: RedisOptions | string | ClusterOptions) =>
  new Redis(options as unknown as RedisOptions);

export const createRedis = () => getRedisClient(env.REDIS_URL);
export const redis = createRedis();

export const bunRedis = new BunRedisClient(env.REDIS_URL);

export const prisma: PrismaClient<never, GlobalOmitConfig, DefaultArgs> = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: env.DATABASE_URL,
  }),
});

class DrizzleCustomLogger implements Logger {
  logQuery(query: string, params: unknown[]): void {
    //log.debug({ query, params }, "Drizzle query");
  }
}

const pool = new Pool({ connectionString: env.DATABASE_URL });
export const drizzle = drizzlePg({
  client: pool,
  relations,
  logger: dev ? new DrizzleCustomLogger() : undefined,
});
