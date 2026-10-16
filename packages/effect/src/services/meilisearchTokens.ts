import { Array, Effect, HashSet, pipe } from "effect";
import { buildScopedKey, RedisClientService } from "#services/redis";

export const MEILISEARCH_SEARCH_RULES_VERSION = 10;

export const meilisearchTokenKey = (memberId: string) =>
  `${buildScopedKey(`reintersect::{meilisearchTokens}::v${MEILISEARCH_SEARCH_RULES_VERSION}`)}::${memberId}`;

export const evictMeilisearchTokens = Effect.fn("meilisearch.evictTokens")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const redis = yield* RedisClientService;

  const keys = pipe(
    memberIds,
    HashSet.fromIterable,
    Array.fromIterable,
    Array.map(meilisearchTokenKey),
  );

  yield* Effect.annotateCurrentSpan({ "meilisearch.tokens.count": keys.length });

  return yield* redis.unlink(keys);
});
