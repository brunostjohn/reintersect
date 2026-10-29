import type { RedisError } from "@reintersect/effect/errors";
import type { StoryFileOwners } from "./storyFileOwners";
import { buildScopedKey, RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Option, Schema } from "effect";
import { StoryFileOwnersSchema } from "./storyFileOwners";

export const STORY_FILES_CACHE_TTL = Duration.seconds(60);

const StoryFileOwnersJsonSchema = Schema.parseJson(StoryFileOwnersSchema);

interface StoryFilesKeyOptions {
  readonly publicLinkId: string;
  readonly token: string;
}

const storyFilesKey = ({ publicLinkId, token }: StoryFilesKeyOptions) =>
  `${buildScopedKey("reintersect::{publicLinkStoryFiles}::v1")}::${publicLinkId}::${token}`;

const cacheMiss = (error: RedisError) =>
  Effect.logWarning("The shared story file cache could not be read", {
    cause: error.cause._tag,
  }).pipe(Effect.as(Option.none<string>()));

const ignoreWriteFailure = (error: RedisError) =>
  Effect.logWarning("The shared story file cache could not be written", {
    cause: error.cause._tag,
  });

export interface CachedStoryFileOwnersOptions<E, R> extends StoryFilesKeyOptions {
  readonly compute: Effect.Effect<StoryFileOwners, E, R>;
}

export const cachedStoryFileOwners = Effect.fn("publicLinks.storyFiles.owners")(function* <E, R>({
  publicLinkId,
  token,
  compute,
}: CachedStoryFileOwnersOptions<E, R>) {
  const redis = yield* RedisClientService;

  const key = storyFilesKey({ publicLinkId, token });
  const cached = yield* redis
    .get(key)
    .pipe(Effect.map(Option.fromNullable), Effect.catchTag("RedisError", cacheMiss));
  const decoded = Option.flatMap(cached, Schema.decodeUnknownOption(StoryFileOwnersJsonSchema));

  yield* Effect.annotateCurrentSpan("publicLink.storyFiles.cached", Option.isSome(decoded));

  if (Option.isSome(decoded)) return decoded.value;

  const owners = yield* compute;
  const json = yield* Schema.encode(StoryFileOwnersJsonSchema)(owners).pipe(Effect.orDie);

  yield* redis
    .set(key, json, { expire: STORY_FILES_CACHE_TTL })
    .pipe(Effect.catchTag("RedisError", ignoreWriteFailure));

  return owners;
});
