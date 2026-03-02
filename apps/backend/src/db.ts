import type { ClusterOptions, RedisOptions, Redis as RedisType } from "ioredis";
import { RedisClient as BunRedisClient, SQL } from "bun";
import { type AutoCacheConfig, CacheCase, getPrismaClient } from "@reintersect/database";
import { type Logger, relations, upstashCache } from "@reintersect/database/drizzle";
import { drizzleBun } from "@reintersect/database/drizzle/bun";
import SuperJSON from "superjson";
import { dev } from "./dev";
import { env } from "./env";
import { getFile } from "./fs";
import { log } from "./log";

// stupid fucking otel
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;
export const getRedisClient = (options?: RedisOptions | string | ClusterOptions) =>
  new Redis(options as unknown as RedisOptions);

export const createRedis = () => getRedisClient(env.REDIS_URL);
export const redis = createRedis();

export const bunRedis = new BunRedisClient(env.REDIS_URL);

const auto: AutoCacheConfig = false;
const { extendedPrisma: dbExtended, prisma: dbUnextended } = getPrismaClient(
  env.DATABASE_URL,
  {
    ttl: 60,
    stale: 30,
    auto,
    logger: log,
    transformer: {
      deserialize: (data) => SuperJSON.parse(data),
      serialize: (data) => SuperJSON.stringify(data),
    },
    type: "JSON",
    cacheKey: {
      case: CacheCase.CAMEL_CASE,
      delimiter: "::",
      prefix: "reintersect",
    },
  },
  redis,
  false,
  dev,
);

class DrizzleCustomLogger implements Logger {
  logQuery(query: string, params: unknown[]): void {
    //log.debug({ query, params }, "Drizzle query");
  }
}

const bunSql = new SQL(env.DATABASE_URL);
export const drizzle = drizzleBun({
  client: bunSql,
  relations,
  cache: upstashCache({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  }),
  logger: dev ? new DrizzleCustomLogger() : undefined,
});

export { dbUnextended };

export { LivePrismaLayer } from "./services";

export const db = dbExtended!.$extends({
  name: "imageUrl",
  result: {
    user: {
      imageUrl: {
        needs: { image: true },
        compute: ({ image }) => (image ? getFile({ key: image }) : null),
      },
    },
    organization: {
      logoUrl: {
        needs: { logo: true },
        compute: ({ logo }) => (logo ? getFile({ key: logo }) : null),
      },
    },
  },
});
