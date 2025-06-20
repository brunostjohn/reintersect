import { AutoCacheConfig, CacheCase, getPrismaClient } from "@reintersect/database";
import { ClusterNode, ClusterOptions, RedisOptions, type Redis as RedisType } from "ioredis";
// stupid fucking otel
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;
export const getRedisClient = (
  options?: RedisOptions | string | ClusterOptions,
  nodes?: ClusterNode[],
  mode: "dev" | "prod" = "prod"
) =>
  mode === "dev"
    ? new Redis(options as unknown as RedisOptions)
    : new Redis.Cluster(nodes!, options as unknown as ClusterOptions);

import SuperJSON from "superjson";
import { env } from "./env";
import { getFile } from "./fs";
import { dev } from "./utils";
import { log } from "./log";

const redisOptions: ClusterOptions = {
  dnsLookup: (address, callback) => callback(null, address),
  redisOptions: {
    tls: {},
  },
};
const clusterNodes: ClusterNode[] = [
  {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
  },
];
export const createRedis = () =>
  getRedisClient(
    dev ? env.REDIS_URL : { ...redisOptions },
    dev ? undefined : clusterNodes,
    dev ? "dev" : "prod"
  );
export const redis = createRedis();

const auto: AutoCacheConfig = {
  excludedModels: ["Post"],
  excludedOperations: ["findFirst", "count", "findMany"],
  models: [
    {
      model: "User",
      excludedOperations: ["count"],
      ttl: 10,
      stale: 5,
    },
  ],
  ttl: 30,
};
export const db = getPrismaClient(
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
  dev
).$extends({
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
