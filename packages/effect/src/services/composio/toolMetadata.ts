import { KeyValueStore } from "@effect/platform";
import { Duration, Effect, Option, Schema } from "effect";
import { NotFoundError } from "#errors/generic";
import { Composio } from "#services/composio/service";
import { RedisClientService } from "#services/redis";
import { makeRedisKeyValueStoreKey } from "#services/redisKeyValueStore/keys";

const TOOL_METADATA_TTL = Duration.days(30);

const ToolMetadataSchema = Schema.Struct({
  toolkitSlug: Schema.String,
  toolName: Schema.String,
});

const toolMetadataCacheKey = (slug: string) => `composio::tool::${slug}`;

export const readToolMetadata = Effect.fn("composio.readToolMetadata")(function* (slug: string) {
  const composio = yield* Composio;
  const kv = yield* KeyValueStore.KeyValueStore;
  const redis = yield* RedisClientService;

  const cache = kv.forSchema(ToolMetadataSchema);
  const key = toolMetadataCacheKey(slug);

  const cached = yield* cache.get(key).pipe(Effect.catchAll(() => Effect.succeedNone));

  if (Option.isSome(cached)) return cached.value;

  const tool = yield* composio.tools.getRawComposioToolBySlug(slug);

  if (!tool.toolkit) {
    return yield* new NotFoundError({ message: `Tool ${slug} has no toolkit` });
  }

  const metadata = { toolkitSlug: tool.toolkit.slug, toolName: tool.name };

  yield* cache.set(key, metadata).pipe(
    Effect.andThen(redis.expire(makeRedisKeyValueStoreKey(key), TOOL_METADATA_TTL)),
    Effect.catchAll(() => Effect.void),
  );

  return metadata;
});
