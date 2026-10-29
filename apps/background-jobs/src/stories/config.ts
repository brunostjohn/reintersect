import type { ProseCheckOptions } from "#voice/check";
import { Config, Duration, Effect } from "effect";

export const storiesJobsEnabled = Config.boolean("STORIES_JOBS").pipe(
  Config.withDefault(true),
  Effect.orDie,
);

export const STORY_EMBEDDING_DEFAULT_MODEL = "openai/text-embedding-3-small";

export const storyEmbeddingModel = Config.string("AI_STORIES_EMBEDDING_MODEL").pipe(
  Config.withDefault(STORY_EMBEDDING_DEFAULT_MODEL),
  Effect.orDie,
);

export const STORY_WRITE_DEFAULT_MIN_INTERVAL = Duration.minutes(30);

export const storyWriteMinInterval = Config.duration("STORIES_WRITE_MIN_INTERVAL").pipe(
  Config.withDefault(STORY_WRITE_DEFAULT_MIN_INTERVAL),
  Effect.orDie,
);

export const storyCollabInternalUrl = Config.string("STORY_COLLAB_INTERNAL_URL");

export const storyCollabServiceSecret = Config.redacted("STORY_COLLAB_SERVICE_SECRET");

export const STORY_PROSE = { emojiCap: 0, productName: true } satisfies ProseCheckOptions;
