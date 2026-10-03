import { evictMeilisearchTokens } from "@reintersect/effect/services";
import { captureException } from "@sentry/bun";
import { Effect, HashSet } from "effect";

export const invalidateMeilisearchTokens = Effect.fn("meilisearch.invalidateTokens")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const tokenCount = HashSet.size(HashSet.fromIterable(memberIds));

  yield* evictMeilisearchTokens(memberIds).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Failed to invalidate Meilisearch tokens", {
        cause: error,
        tokenCount,
      }).pipe(
        Effect.zipRight(
          Effect.sync(() =>
            captureException(error, {
              extra: { tokenCount },
              tags: { operation: "meilisearch-token-invalidation" },
            }),
          ).pipe(Effect.asVoid),
        ),
        Effect.catchAllCause((cause) =>
          Effect.logError("Failed to report Meilisearch token invalidation failure", {
            cause,
            tokenCount,
          }),
        ),
      ),
    ),
  );
});
