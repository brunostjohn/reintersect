import type { RecentActivityRecord } from "./types";
import { Array, Chunk, Clock, Effect, Order, Record } from "effect";
import { RedisClientService } from "#services/redis";
import { makeBatchedWriter } from "./batch";
import {
  RECENT_ACTIVITY_FLUSH_SIZE,
  RECENT_ACTIVITY_FLUSH_WINDOW,
  RECENT_ACTIVITY_QUEUE_CAPACITY,
  RECENT_ACTIVITY_SHUTDOWN_GRACE,
  RECENT_ACTIVITY_WRITE_CONCURRENCY,
  type RecentActivityEntry,
  type RecentActivityEvent,
} from "./schema";
import { readRecentActivity, writeRecentActivityBatch } from "./store";

const byRecordedAt = Order.mapInput(Order.number, (entry: RecentActivityEntry) => entry.at);

export class RecentActivity extends Effect.Service<RecentActivity>()(
  "@reintersect/effect/services/RecentActivity",
  {
    scoped: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const flush = Effect.fn("RecentActivity.flush")(function* (
        records: Chunk.Chunk<RecentActivityRecord>,
      ) {
        const groups = Array.groupBy(Chunk.toReadonlyArray(records), ({ memberId }) => memberId);

        yield* Effect.forEach(
          Record.toEntries(groups),
          ([memberId, group]) =>
            writeRecentActivityBatch({
              connection: redis.getConnection,
              memberId,
              entries: Array.sort(
                Array.map(group, ({ entry }) => entry),
                byRecordedAt,
              ),
            }).pipe(
              Effect.catchTag("RedisError", (error) =>
                Effect.logWarning("Recent activity batch dropped", {
                  cause: error,
                  count: group.length,
                }),
              ),
            ),
          { concurrency: RECENT_ACTIVITY_WRITE_CONCURRENCY, discard: true },
        );
      });

      const writer = yield* makeBatchedWriter<RecentActivityRecord>({
        capacity: RECENT_ACTIVITY_QUEUE_CAPACITY,
        flushSize: RECENT_ACTIVITY_FLUSH_SIZE,
        flushWindow: RECENT_ACTIVITY_FLUSH_WINDOW,
        shutdownGrace: RECENT_ACTIVITY_SHUTDOWN_GRACE,
        flush,
      });

      const record = Effect.fn("RecentActivity.record")(function* (
        memberId: string,
        event: RecentActivityEvent,
      ) {
        const at = yield* Clock.currentTimeMillis;

        yield* Effect.annotateCurrentSpan({ kind: event.kind });
        yield* writer.offer({ memberId, entry: { ...event, at } });
      });

      const list = Effect.fn("RecentActivity.list")((memberId: string) =>
        readRecentActivity(redis.getConnection, memberId),
      );

      return { list, record } as const;
    }),
  },
) {}
