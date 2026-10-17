import type { MultiSearchQuery, RecordAny } from "meilisearch";
import type { MemoryScope } from "#schema/index";
import { MeilisearchService } from "@reintersect/effect/services/meilisearch";
import { Effect, Array as EffectArray, Option, pipe, Schema } from "effect";
import {
  ENTITIES_INDEX_UID,
  ENTITY_EMBEDDER,
  MEMORY_ENTITY_INDEX_LOOKUPS,
  MEMORY_ENTITY_INDEX_SCORE_THRESHOLD,
  MEMORY_ENTITY_INDEX_SEMANTIC_RATIO,
} from "./constants";
import { memoryScopeFilter } from "./filters";

const EntityIndexHit = Schema.Struct({
  normalizedName: Schema.String,
  _rankingScore: Schema.optional(Schema.Number),
});

const decodeEntityIndexHits = Schema.decodeUnknown(Schema.Array(EntityIndexHit));

export interface SearchEntityIndexOptions {
  readonly keywordOnly: boolean;
  readonly names: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

export interface EntityIndexMatch {
  readonly name: string;
  readonly normalizedName: string;
  readonly score: number;
}

const matching = (keywordOnly: boolean) =>
  keywordOnly
    ? {}
    : { hybrid: { embedder: ENTITY_EMBEDDER, semanticRatio: MEMORY_ENTITY_INDEX_SEMANTIC_RATIO } };

const buildEntityIndexQuery = ({
  filter,
  keywordOnly,
  name,
}: {
  readonly filter: string;
  readonly keywordOnly: boolean;
  readonly name: string;
}): MultiSearchQuery => ({
  indexUid: ENTITIES_INDEX_UID,
  q: name,
  filter,
  limit: 1,
  rankingScoreThreshold: MEMORY_ENTITY_INDEX_SCORE_THRESHOLD,
  showRankingScore: true,
  attributesToRetrieve: ["normalizedName"],
  ...matching(keywordOnly),
});

export const searchEntityIndex = Effect.fn("agentMemory.entityIndex")(function* ({
  keywordOnly,
  names,
  organizationId,
  scopes,
}: SearchEntityIndexOptions) {
  const meilisearch = yield* MeilisearchService;

  const lookups = EffectArray.take(names, MEMORY_ENTITY_INDEX_LOOKUPS);

  if (lookups.length === 0 || scopes.length === 0) return EffectArray.empty<EntityIndexMatch>();

  const filter = `orgId = ${JSON.stringify(organizationId)} AND ${memoryScopeFilter(scopes)}`;
  const response = yield* meilisearch.multiSearch<RecordAny>({
    queries: EffectArray.map(lookups, (name) =>
      buildEntityIndexQuery({ filter, keywordOnly, name }),
    ),
  });
  const matches = yield* Effect.forEach(
    EffectArray.zip(lookups, response.results),
    ([name, result]) =>
      decodeEntityIndexHits(result.hits).pipe(
        Effect.map((hits) =>
          pipe(
            EffectArray.head(hits),
            Option.map(
              (hit): EntityIndexMatch => ({
                name,
                normalizedName: hit.normalizedName,
                score: hit._rankingScore ?? 0,
              }),
            ),
          ),
        ),
      ),
  );

  yield* Effect.annotateCurrentSpan({
    "memory.entity_index_lookups": lookups.length,
    "memory.entity_index_matches": EffectArray.getSomes(matches).length,
  });

  return EffectArray.getSomes(matches);
});
