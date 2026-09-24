import { KeyValueStore } from "@effect/platform";
import { Clock, Duration, Effect, Schema } from "effect";
import { type WorkspaceGranolaFolder, WorkspaceGranolaFolderSchema } from "#schema/integrations";
import { RedisClientService } from "#services/redis";
import { makeRedisKeyValueStoreKey } from "#services/redisKeyValueStore";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export const GRANOLA_FOLDERS_FRESH_FOR = Duration.minutes(2);
export const GRANOLA_FOLDERS_TTL = Duration.hours(24);

const GranolaFoldersEntry = Schema.Struct({
  folders: Schema.Array(WorkspaceGranolaFolderSchema),
  fetchedAt: Schema.Number,
});

const makeGranolaFoldersKey = (integrationId: string) => `granola-folders::${integrationId}`;

export const readGranolaFolders = Effect.fn("granolaFoldersCache.read")(function* (
  integrationId: string,
) {
  const kv = yield* KeyValueStore.KeyValueStore;

  return yield* kv.forSchema(GranolaFoldersEntry).get(makeGranolaFoldersKey(integrationId));
});

export const writeGranolaFolders = Effect.fn("granolaFoldersCache.write")(
  function* (integrationId: string, folders: readonly WorkspaceGranolaFolder[]) {
    const kv = yield* KeyValueStore.KeyValueStore;
    const redis = yield* RedisClientService;
    const fetchedAt = yield* Clock.currentTimeMillis;

    const key = makeGranolaFoldersKey(integrationId);

    yield* kv.forSchema(GranolaFoldersEntry).set(key, { folders, fetchedAt });
    yield* redis.expire(makeRedisKeyValueStoreKey(key), GRANOLA_FOLDERS_TTL);
  },
  logAndIgnoreFailure({ label: "granolaFoldersCache.write" }),
);
