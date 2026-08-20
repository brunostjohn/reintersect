import { KeyValueStore } from "@effect/platform";
import { Duration, Effect, Option, Schema } from "effect";
import { Composio } from "#services/composio/service";
import { RedisClientService } from "#services/redis";
import { makeRedisKeyValueStoreKey } from "#services/redisKeyValueStore/keys";

const TOOLKIT_METADATA_TTL = Duration.days(1);

const ToolkitMetadataSchema = Schema.Struct({
  name: Schema.String,
});

const toolkitMetadataCacheKey = (slug: string) => `composio::toolkit::${slug}`;

export const readToolkitMetadata = Effect.fn("composio.readToolkitMetadata")(function* (
  slug: string,
) {
  const composio = yield* Composio;
  const kv = yield* KeyValueStore.KeyValueStore;
  const redis = yield* RedisClientService;

  const cache = kv.forSchema(ToolkitMetadataSchema);
  const key = toolkitMetadataCacheKey(slug);

  const cached = yield* cache.get(key).pipe(Effect.catchAll(() => Effect.succeedNone));

  if (Option.isSome(cached)) return cached.value;

  const toolkit = yield* composio.toolkits.getBySlug(slug);
  const metadata = { name: toolkit.name };

  yield* cache.set(key, metadata).pipe(
    Effect.andThen(redis.expire(makeRedisKeyValueStoreKey(key), TOOLKIT_METADATA_TTL)),
    Effect.catchAll(() => Effect.void),
  );

  return metadata;
});
