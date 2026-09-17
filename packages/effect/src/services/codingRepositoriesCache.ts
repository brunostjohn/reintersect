import { KeyValueStore } from "@effect/platform";
import { Duration, Effect, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { makeRedisKeyValueStoreKey } from "#services/redisKeyValueStore";
import {
  type CodingRepositorySummary,
  CodingRepositorySummarySchema,
} from "#types/codingRepositories";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export const CODING_REPOSITORIES_TTL = Duration.minutes(10);

const CodingRepositories = Schema.Array(CodingRepositorySummarySchema);

const makeCodingRepositoriesKey = (orgId: string) => `coding-repositories::${orgId}`;

export const readCodingRepositories = Effect.fn("codingRepositoriesCache.read")(function* (
  orgId: string,
) {
  const kv = yield* KeyValueStore.KeyValueStore;

  return yield* kv.forSchema(CodingRepositories).get(makeCodingRepositoriesKey(orgId));
});

export const writeCodingRepositories = Effect.fn("codingRepositoriesCache.write")(
  function* (orgId: string, repositories: readonly CodingRepositorySummary[]) {
    const kv = yield* KeyValueStore.KeyValueStore;
    const redis = yield* RedisClientService;

    const key = makeCodingRepositoriesKey(orgId);

    yield* kv.forSchema(CodingRepositories).set(key, repositories);
    yield* redis.expire(makeRedisKeyValueStoreKey(key), CODING_REPOSITORIES_TTL);
  },
  logAndIgnoreFailure({ label: "codingRepositoriesCache.write" }),
);
