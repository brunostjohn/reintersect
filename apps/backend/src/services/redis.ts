import { Effect, Redacted } from "effect";
import { Resource } from "../resource";
import { dev } from "../dev";
import { ClusterNode, ClusterOptions, type Redis as RedisType } from "ioredis";
// stupid fucking otel
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;

export class RedisClientService extends Effect.Service<RedisClientService>()(
  "@reintersect/backend/redis/RedisClientService",
  {
    effect: Effect.gen(function* () {
      const resource = yield* Resource;
      const backendRedis = yield* resource.get("BackendRedis");

      const redisOptions: ClusterOptions = {
        dnsLookup: (address, callback) => callback(null, address),
        redisOptions: {
          password: Redacted.value(backendRedis).password,
          username: Redacted.value(backendRedis).username,
          tls: {},
          showFriendlyErrorStack: true,
        },
      };

      const clusterNodes: ClusterNode[] = [
        {
          host: Redacted.value(backendRedis).host,
          port: Redacted.value(backendRedis).port,
        },
      ];

      const connectionString = `redis://${Redacted.value(backendRedis).host}:${Redacted.value(backendRedis).port}`;

      yield* Effect.log(`MAKING A REDIS IN ${dev ? "DEV" : "PROD"}`);
      const redis = yield* Effect.sync(() =>
        dev
          ? new Redis(connectionString, {
              showFriendlyErrorStack: true,
              maxRetriesPerRequest: null,
            })
          : new Redis.Cluster(clusterNodes, redisOptions)
      );

      return {
        getConnection: redis,
      };
    }),
    dependencies: [Resource.Default],
  }
) {}
