import type { MultiSearchQuery } from "meilisearch";
import type { MemoryScope } from "#schema/index";
import type { JoinEntityFilterOptions } from "./filters";
import type { MemoryDedupFact } from "./types";
import { Array as EffectArray, pipe } from "effect";
import { scopeKey } from "#schema/index";
import {
  ENTITIES_INDEX_UID,
  MEMORIES_INDEX_UID,
  MEMORY_DEDUP_CANDIDATES_PER_FACT,
  MEMORY_DEDUP_MAX_QUERIES,
  MEMORY_EMBEDDER,
  MEMORY_ENTITY_QUERY_HIT_LIMIT,
  MEMORY_HYBRID_RANKING_SCORE_THRESHOLD,
  MEMORY_JOIN_ENTITY_LIMIT,
  MEMORY_KEYWORD_RANKING_SCORE_THRESHOLD,
  MEMORY_NEAR_DUPLICATE_CANDIDATES,
  MEMORY_NEAR_DUPLICATE_QUERY_LIMIT,
  MEMORY_NEAR_DUPLICATE_RANKING_SCORE_THRESHOLD,
  MEMORY_RETRIEVAL_ATTRIBUTES,
  MEMORY_RETRIEVAL_LIMIT,
  MEMORY_RETRIEVAL_OVER_FETCH,
  MEMORY_SEMANTIC_RATIO,
} from "./constants";
import { joinEntityFilter, memoryDedupFilter, memoryRetrievalFilter } from "./filters";

export interface BuildRetrievalQueryOptions {
  readonly entities?: ReadonlyArray<string>;
  readonly entityIds?: ReadonlyArray<string>;
  readonly keywordOnly: boolean;
  readonly nowEpochSeconds: number;
  readonly orgId: string;
  readonly query: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

export interface BuildEntityRetrievalQueryOptions extends BuildRetrievalQueryOptions {
  readonly entities: ReadonlyArray<string>;
}

export interface BuildDedupQueriesOptions {
  readonly facts: ReadonlyArray<MemoryDedupFact>;
  readonly keywordOnly: boolean;
  readonly orgId: string;
}

export interface BuildNearDuplicateQueriesOptions {
  readonly facts: ReadonlyArray<MemoryDedupFact>;
  readonly organizationId: string;
}

const NEAR_DUPLICATE_STATUS_CLAUSE = `status IN [${JSON.stringify("current")}, ${JSON.stringify("forgotten")}]`;

const matching = (keywordOnly: boolean) =>
  keywordOnly
    ? { matchingStrategy: "frequency" as const }
    : { hybrid: { embedder: MEMORY_EMBEDDER, semanticRatio: MEMORY_SEMANTIC_RATIO } };

const rankingScoreThreshold = (keywordOnly: boolean) =>
  keywordOnly ? MEMORY_KEYWORD_RANKING_SCORE_THRESHOLD : MEMORY_HYBRID_RANKING_SCORE_THRESHOLD;

export const buildRetrievalQuery = ({
  entities,
  entityIds,
  keywordOnly,
  nowEpochSeconds,
  orgId,
  query,
  scopes,
}: BuildRetrievalQueryOptions): MultiSearchQuery => ({
  indexUid: MEMORIES_INDEX_UID,
  q: query,
  filter: memoryRetrievalFilter({ entities, entityIds, nowEpochSeconds, orgId, scopes }),
  limit: MEMORY_RETRIEVAL_LIMIT * MEMORY_RETRIEVAL_OVER_FETCH,
  rankingScoreThreshold: rankingScoreThreshold(keywordOnly),
  showRankingScore: true,
  attributesToRetrieve: [...MEMORY_RETRIEVAL_ATTRIBUTES],
  ...matching(keywordOnly),
});

export const buildEntityRetrievalQuery = (
  options: BuildEntityRetrievalQueryOptions,
): MultiSearchQuery => ({
  ...buildRetrievalQuery(options),
  limit: MEMORY_ENTITY_QUERY_HIT_LIMIT,
});

export const buildJoinEntityQuery = (options: JoinEntityFilterOptions): MultiSearchQuery => ({
  indexUid: ENTITIES_INDEX_UID,
  q: "",
  filter: joinEntityFilter(options),
  sort: ["memoryCount:desc"],
  limit: MEMORY_JOIN_ENTITY_LIMIT,
  attributesToRetrieve: ["id"],
});

export const buildDedupQueries = ({
  facts,
  keywordOnly,
  orgId,
}: BuildDedupQueriesOptions): ReadonlyArray<MultiSearchQuery> =>
  pipe(
    facts,
    EffectArray.take(MEMORY_DEDUP_MAX_QUERIES),
    EffectArray.map((fact) => ({
      indexUid: MEMORIES_INDEX_UID,
      q: fact.text,
      filter: memoryDedupFilter({ orgId, scopeKey: scopeKey(fact.scope) }),
      limit: MEMORY_DEDUP_CANDIDATES_PER_FACT,
      rankingScoreThreshold: rankingScoreThreshold(keywordOnly),
      showRankingScore: true,
      attributesToRetrieve: [...MEMORY_RETRIEVAL_ATTRIBUTES],
      ...matching(keywordOnly),
    })),
  );

export const buildNearDuplicateQueries = ({
  facts,
  organizationId,
}: BuildNearDuplicateQueriesOptions): ReadonlyArray<MultiSearchQuery> =>
  pipe(
    facts,
    EffectArray.take(MEMORY_NEAR_DUPLICATE_QUERY_LIMIT),
    EffectArray.map((fact) => ({
      indexUid: MEMORIES_INDEX_UID,
      q: fact.text,
      filter: `${memoryDedupFilter({ orgId: organizationId, scopeKey: scopeKey(fact.scope) })} AND ${NEAR_DUPLICATE_STATUS_CLAUSE}`,
      limit: MEMORY_NEAR_DUPLICATE_CANDIDATES,
      matchingStrategy: "last" as const,
      rankingScoreThreshold: MEMORY_NEAR_DUPLICATE_RANKING_SCORE_THRESHOLD,
      showRankingScore: true,
      attributesToRetrieve: [...MEMORY_RETRIEVAL_ATTRIBUTES],
    })),
  );
