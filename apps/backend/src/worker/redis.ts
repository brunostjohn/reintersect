import { dev } from "@/dev";
import { ClusterNode, ClusterOptions, RedisOptions, type Redis as RedisType } from "ioredis";
import { Resource } from "sst";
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
    maxRetriesPerRequest: null,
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
      ? {
          host: "localhost",
          port: process.env.IN_PLAYWRIGHT ? 6377 : 6379,
          showFriendlyErrorStack: true,
          maxRetriesPerRequest: null,
        }
      : { ...redisOptions },
    dev ? undefined : clusterNodes,
    dev ? "dev" : "prod"
  );
export const redis = createRedis();
