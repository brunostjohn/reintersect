import { ClusterNode, ClusterOptions, Redis, RedisOptions } from "ioredis";

export const getRedisClient = (
  options?: RedisOptions | string | ClusterOptions,
  nodes?: ClusterNode[],
  mode: "dev" | "prod" = "prod"
) =>
  mode === "dev"
    ? new Redis(options as unknown as RedisOptions)
    : new Redis.Cluster(nodes!, options as unknown as ClusterOptions);

export { type RedisOptions, type ClusterNode, type ClusterOptions } from "ioredis";
export { Redis } from "ioredis";
