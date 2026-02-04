import SuperJSON from "superjson";
import { getFile } from "./fs";
import { dev } from "./dev";
import { log } from "./log";
import { AutoCacheConfig, CacheCase, getPrismaClient } from "@reintersect/database";
import { ClusterOptions, RedisOptions, type Redis as RedisType } from "ioredis";
import { env } from "./env";

// stupid fucking otel
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;
export const getRedisClient = (options?: RedisOptions | string | ClusterOptions) =>
  new Redis(options as unknown as RedisOptions);

export const createRedis = () => getRedisClient(env.REDIS_URL);
export const redis = createRedis();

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
