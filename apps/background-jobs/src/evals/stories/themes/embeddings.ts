import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, HashMap, Option, Schema, String } from "effect";
import { embedTexts } from "#ai/embeddings";
import { readJsonFixture } from "#evals/corpus";
import { storyArtifactDirectory } from "#evals/stories/runs/artifacts";
import { storyEmbeddingModel } from "#stories/config";
import { STORY_EMBEDDING_CHUNK } from "#stories/themes/embed";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { StoryUnitEligibility } from "#stories/units/types";

const EmbeddingCacheSchema = Schema.Struct({
  corpusVersion: Schema.String,
  seed: Schema.Number,
  model: Schema.String,
  dimensions: Schema.Number,
  units: Schema.Array(
    Schema.Struct({
      unitKey: Schema.String,
      textHash: Schema.String,
      vector: Schema.Array(Schema.Number),
    }),
  ),
});

type EmbeddingCache = typeof EmbeddingCacheSchema.Type;

const NOT_IN_CACHE = Option.none<EmbeddingCache>();

const embeddable = (units: ReadonlyArray<LoadedStoryUnit>) =>
  Array.filter(
    units,
    ({ draft, text }) =>
      StoryUnitEligibility.$is("Eligible")(draft.eligibility) && String.isNonEmpty(text.trim()),
  );

interface CacheMatchOptions {
  readonly corpus: StoriesCorpus;
  readonly model: string;
  readonly wanted: ReadonlyArray<LoadedStoryUnit>;
}

const cacheCovers = (cache: EmbeddingCache, { corpus, model, wanted }: CacheMatchOptions) => {
  const hashes = HashMap.fromIterable(
    Array.map(cache.units, ({ unitKey, textHash }) => [unitKey, textHash] as const),
  );

  return (
    cache.corpusVersion === corpus.version &&
    cache.seed === corpus.seed &&
    cache.model === model &&
    cache.dimensions === STORY_EMBEDDING_DIMENSIONS &&
    Array.every(wanted, ({ draft }) =>
      Option.contains(HashMap.get(hashes, draft.sourceKey), draft.textHash),
    )
  );
};

const embeddingsOf = (cache: EmbeddingCache) =>
  HashMap.fromIterable(Array.map(cache.units, ({ unitKey, vector }) => [unitKey, vector] as const));

export interface CorpusEmbeddingsOptions {
  readonly corpus: StoriesCorpus;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

export const corpusEmbeddings = Effect.fn("evals.stories.themes.embeddings")(function* ({
  corpus,
  units,
}: CorpusEmbeddingsOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const model = yield* storyEmbeddingModel;
  const wanted = embeddable(units);
  const directory = yield* storyArtifactDirectory({ suite: "themes", part: "embeddings" });
  const cachePath = path.join(
    directory,
    `${corpus.version}-seed${corpus.seed}-${model.replace(/[^a-z0-9]+/gi, "-")}.json`,
  );

  const cached = yield* readJsonFixture(cachePath, EmbeddingCacheSchema).pipe(
    Effect.asSome,
    Effect.catchTags({
      SystemError: () => Effect.succeed(NOT_IN_CACHE),
      BadArgument: () => Effect.succeed(NOT_IN_CACHE),
      ParseError: () => Effect.succeed(NOT_IN_CACHE),
    }),
  );
  const reusable = Option.filter(cached, (stored) =>
    cacheCovers(stored, { corpus, model, wanted }),
  );

  if (Option.isSome(reusable)) {
    return {
      embeddings: embeddingsOf(reusable.value),
      model,
      cached: true,
      costUsd: 0,
      inputTokens: 0,
    };
  }

  const embedded = yield* embedTexts({
    model,
    texts: Array.map(wanted, ({ text }) => text),
    dimensions: STORY_EMBEDDING_DIMENSIONS,
    batchSize: STORY_EMBEDDING_CHUNK,
    observability: {
      spanName: "evals_stories_unit_embeddings",
      properties: { seed: corpus.seed, corpus_version: corpus.version },
    },
  });
  const cache: EmbeddingCache = {
    corpusVersion: corpus.version,
    seed: corpus.seed,
    model: embedded.model,
    dimensions: STORY_EMBEDDING_DIMENSIONS,
    units: Array.zipWith(wanted, embedded.vectors, ({ draft }, vector) => ({
      unitKey: draft.sourceKey,
      textHash: draft.textHash,
      vector,
    })),
  };

  yield* fileSystem.makeDirectory(directory, { recursive: true });
  yield* fileSystem.writeFileString(cachePath, JSON.stringify(cache));

  return {
    embeddings: embeddingsOf(cache),
    model,
    cached: false,
    costUsd: embedded.costUsd,
    inputTokens: embedded.inputTokens,
  };
});
