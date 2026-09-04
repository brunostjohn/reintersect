import type { ToolkitAuthTypes } from "#ai/dualComposio/routing";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Option, Schema } from "effect";
import { ToolkitAuthTypeSchema } from "#ai/schema";

export const AUTH_TYPES_CACHE_TTL = Duration.minutes(5);

const CachedAuthTypesSchema = Schema.parseJson(
  Schema.Array(Schema.Tuple(Schema.String, ToolkitAuthTypeSchema)),
);

const decodeCachedAuthTypes = Schema.decodeUnknownOption(CachedAuthTypesSchema);

export interface AuthTypesCacheKeyOptions {
  readonly memberId: string;
  readonly orgId: string;
  readonly connectionFingerprint: string;
}

export const authTypesCacheKey = ({
  memberId,
  orgId,
  connectionFingerprint,
}: AuthTypesCacheKeyOptions) =>
  `reintersect::composio-auth-types::{${memberId}}::${orgId}::${connectionFingerprint}`;

export const readCachedAuthTypes = Effect.fn("ai.dualComposio.readCachedAuthTypes")(function* (
  key: string,
) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(key).pipe(Effect.orElseSucceed(() => null));

  return Option.fromNullable(stored).pipe(
    Option.flatMap(decodeCachedAuthTypes),
    Option.map((entries): ToolkitAuthTypes => new Map(entries)),
  );
});

export const writeCachedAuthTypes = Effect.fn("ai.dualComposio.writeCachedAuthTypes")(function* (
  key: string,
  authTypes: ToolkitAuthTypes,
) {
  const redis = yield* RedisClientService;

  yield* redis
    .set(key, JSON.stringify([...authTypes]), { expire: AUTH_TYPES_CACHE_TTL })
    .pipe(
      Effect.catchAll((error) =>
        Effect.logDebug("Failed to cache the composio toolkit auth types", { cause: error }),
      ),
    );
});
