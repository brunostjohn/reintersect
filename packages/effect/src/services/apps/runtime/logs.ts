import type { ReintersectAppRuntimeTailEntry } from "@reintersect/api/apps/runtime";
import type { ReadAppRuntimeLogsOptions } from "./types";
import { Array, Clock, Duration, Effect, Either, Record, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { redisGetError, redisSetError } from "#services/redis/errors";
import {
  APP_RUNTIME_LOG_ENTRIES_MAX,
  APP_RUNTIME_LOG_KEY_PREFIX,
  APP_RUNTIME_LOG_TTL,
} from "./constants";
import { type AppRuntimeLogEntry, AppRuntimeLogEntrySchema } from "./logSchemas";

const STORED_LOG_LINES_MAX = 50;
const STORED_EXCEPTIONS_MAX = 10;
const STORED_MESSAGE_LENGTH = 1000;

const StoredEntrySchema = Schema.parseJson(AppRuntimeLogEntrySchema);

export const appRuntimeLogKey = (appId: string) => `${APP_RUNTIME_LOG_KEY_PREFIX}:${appId}`;

const storedEntry = (
  entry: ReintersectAppRuntimeTailEntry,
  receivedAt: number,
): AppRuntimeLogEntry => {
  const logs = Array.take(entry.logs, STORED_LOG_LINES_MAX);

  return {
    ...entry,
    receivedAt,
    truncated: entry.truncated || logs.length < entry.logs.length,
    droppedLogs: entry.droppedLogs + entry.logs.length - logs.length,
    logs: Array.map(logs, (line) => ({
      ...line,
      message: line.message.slice(0, STORED_MESSAGE_LENGTH),
    })),
    exceptions: Array.map(Array.take(entry.exceptions, STORED_EXCEPTIONS_MAX), (exception) => ({
      ...exception,
      message: exception.message.slice(0, STORED_MESSAGE_LENGTH),
    })),
  };
};

export class AppRuntimeLogs extends Effect.Service<AppRuntimeLogs>()(
  "@reintersect/effect/AppRuntimeLogs",
  {
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      return {
        append: Effect.fn("appRuntimeLogs.append")(function* (
          entries: ReadonlyArray<ReintersectAppRuntimeTailEntry>,
        ) {
          const receivedAt = yield* Clock.currentTimeMillis;

          const byApp = Array.groupBy(entries, ({ appId }) => appId);

          yield* Effect.forEach(
            Record.toEntries(byApp),
            ([appId, appEntries]) => {
              const key = appRuntimeLogKey(appId);
              const encoded = Array.map(appEntries, (entry) =>
                JSON.stringify(storedEntry(entry, receivedAt)),
              );

              return Effect.tryPromise({
                try: () =>
                  redis.getConnection
                    .multi()
                    .lpush(key, ...encoded)
                    .ltrim(key, 0, APP_RUNTIME_LOG_ENTRIES_MAX - 1)
                    .pexpire(key, Duration.toMillis(APP_RUNTIME_LOG_TTL))
                    .exec(),
                catch: (error) => redisSetError("Failed to append app runtime logs.", error),
              });
            },
            { discard: true },
          );
        }),
        read: Effect.fn("appRuntimeLogs.read")(function* ({
          appId,
          limit,
        }: ReadAppRuntimeLogsOptions) {
          const stored = yield* Effect.tryPromise({
            try: () =>
              redis.getConnection.lrange(
                appRuntimeLogKey(appId),
                0,
                Math.min(limit, APP_RUNTIME_LOG_ENTRIES_MAX) - 1,
              ),
            catch: (error) => redisGetError("Failed to read app runtime logs.", error),
          });

          return Array.filterMap(stored, (json) =>
            Either.getRight(Schema.decodeEither(StoredEntrySchema)(json)),
          );
        }),
      };
    }),
  },
) {}
