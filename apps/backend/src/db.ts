import SuperJSON from "superjson";
import { getFile } from "./fs";
import { dev } from "./dev";
import { log } from "./log";
import { Resource } from "sst";
import {
  AutoCacheConfig,
  CacheCase,
  getPrismaClient,
  PrismaClientService,
  PrismaClient,
} from "@reintersect/database";
import { Effect, Layer } from "effect";
import { ResourceService } from "./resource";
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

const redisOptions: ClusterOptions = {
  dnsLookup: (address, callback) => callback(null, address),
  redisOptions: {
    password: Resource.BackendRedis.password,
    username: Resource.BackendRedis.username,
    tls: {},
    showFriendlyErrorStack: true,
  },
};
const clusterNodes: ClusterNode[] = [
  {
    host: Resource.BackendRedis.host,
    port: Resource.BackendRedis.port,
  },
];
export const createRedis = () =>
  getRedisClient(
    dev
      ? `redis://${Resource.BackendRedis.host}:${Resource.BackendRedis.port}`
      : { ...redisOptions },
    dev ? undefined : clusterNodes,
    dev ? "dev" : "prod"
  );
export const redis = createRedis();

const auto: AutoCacheConfig = false;
const { extendedPrisma: dbExtended, prisma: dbUnextended } = getPrismaClient(
  `postgres://${Resource.BackendDatabase.username}:${Resource.BackendDatabase.password}@${Resource.BackendDatabase.host}:${Resource.BackendDatabase.port}/${Resource.BackendDatabase.database}`,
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
);

export const LivePrismaLayer = Layer.effect(
  PrismaClientService,
  Effect.gen(function* () {
    const resource = yield* ResourceService;
    const backendDatabase = yield* resource.get("BackendDatabase");

    return yield* Effect.sync(() => {
      const prisma = new PrismaClient({
        datasourceUrl: `postgres://${backendDatabase.username}:${backendDatabase.password}@${backendDatabase.host}:${backendDatabase.port}/${backendDatabase.database}`,
      });

      return {
        tx: prisma,
        client: prisma,
      };
    });
  })
);

export { dbUnextended };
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
