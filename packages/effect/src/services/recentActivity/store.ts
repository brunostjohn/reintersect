import type Redis from "ioredis";
import { Array, Duration, Effect, Option, Schema } from "effect";
import { RedisError, RedisGenericCause } from "#errors/redis";
import {
  RECENT_ACTIVITY_CAP,
  RECENT_ACTIVITY_TTL,
  type RecentActivityEntry,
  RecentActivityEntryJson,
  recentActivityKey,
} from "./schema";

interface WriteRecentActivityBatchOptions {
  readonly connection: Redis;
  readonly memberId: string;
  readonly entries: ReadonlyArray<RecentActivityEntry>;
}

const redisFailure = (message: string) => (originalError?: unknown) =>
  new RedisError({ cause: new RedisGenericCause({ message, originalError }) });

export const writeRecentActivityBatch = Effect.fn("recentActivity.writeBatch")(function* ({
  connection,
  memberId,
  entries,
}: WriteRecentActivityBatchOptions) {
  const key = recentActivityKey(memberId);
  const encoded = yield* Effect.forEach(entries, (entry) =>
    Schema.encode(RecentActivityEntryJson)(entry),
  ).pipe(Effect.orDie);

  yield* Effect.annotateCurrentSpan({ count: entries.length });

  const replies = yield* Effect.tryPromise({
    try: () =>
      connection
        .multi()
        .lpush(key, ...encoded)
        .ltrim(key, 0, RECENT_ACTIVITY_CAP - 1)
        .expire(key, Duration.toSeconds(RECENT_ACTIVITY_TTL))
        .exec(),
    catch: redisFailure("Failed to write recent activity"),
  });

  yield* Option.match(Option.fromNullable(replies), {
    onNone: () => Effect.fail(redisFailure("Recent activity transaction was aborted")()),
    onSome: (results) =>
      Option.match(
        Array.findFirst(results, ([error]) => error !== null),
        {
          onNone: () => Effect.void,
          onSome: ([error]) => Effect.fail(redisFailure("Recent activity command failed")(error)),
        },
      ),
  });
});

export const readRecentActivity = Effect.fn("recentActivity.read")(function* (
  connection: Redis,
  memberId: string,
) {
  const raw = yield* Effect.tryPromise({
    try: () => connection.lrange(recentActivityKey(memberId), 0, -1),
    catch: redisFailure("Failed to read recent activity"),
  });

  yield* Effect.annotateCurrentSpan({ count: raw.length });

  return Array.filterMap(raw, (value) => Schema.decodeOption(RecentActivityEntryJson)(value));
});
