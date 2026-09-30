import { buildScopedKey, RedisClientService } from "@reintersect/effect/services";
import { captureException } from "@sentry/bun";
import { Array, Effect, HashSet, pipe } from "effect";

export const MEILISEARCH_SEARCH_RULES_VERSION = 7;

export const meilisearchTokenKey = (memberId: string) =>
  `${buildScopedKey(`reintersect::{meilisearchTokens}::v${MEILISEARCH_SEARCH_RULES_VERSION}`)}::${memberId}`;

export const invalidateMeilisearchTokens = Effect.fn("meilisearch.invalidateTokens")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const redis = yield* RedisClientService;

  const keys = pipe(
    memberIds,
    HashSet.fromIterable,
    Array.fromIterable,
    Array.map(meilisearchTokenKey),
  );

  yield* redis.unlink(keys).pipe(
    Effect.asVoid,
    Effect.when(() => Array.isNonEmptyReadonlyArray(keys)),
    Effect.catchAll((error) =>
      Effect.logWarning("Failed to invalidate Meilisearch tokens", {
        cause: error,
        tokenCount: keys.length,
      }).pipe(
        Effect.zipRight(
          Effect.sync(() =>
            captureException(error, {
              extra: { tokenCount: keys.length },
              tags: { operation: "meilisearch-token-invalidation" },
            }),
          ).pipe(Effect.asVoid),
        ),
        Effect.catchAllCause((cause) =>
          Effect.logError("Failed to report Meilisearch token invalidation failure", {
            cause,
            tokenCount: keys.length,
          }),
        ),
      ),
    ),
  );
});
