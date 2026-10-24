import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { Duration } from "effect";
import { MEMORY_RECENCY_HALF_LIFE_DAYS } from "#schema/kind";

export const MEMORIES_INDEX_UID = "memories";

export const MEMORY_EMBEDDER = EMBEDDER_NAME_BY_INDEX.memories;

export const MEMORY_RETRIEVAL_LIMIT = 8;

export const MEMORY_RETRIEVAL_OVER_FETCH = 4;

export const MEMORY_HYDRATION_OVER_FETCH = 6;

export const MEMORY_SEMANTIC_RATIO = 0.7;

export const MEMORY_HYBRID_RANKING_SCORE_THRESHOLD = 0.2;

export const MEMORY_KEYWORD_RANKING_SCORE_THRESHOLD = 0.1;

export const MEMORY_DEDUP_CANDIDATES_PER_FACT = 8;

export const MEMORY_DEDUP_MAX_QUERIES = 12;

export const MEMORY_NEAR_DUPLICATE_QUERY_LIMIT = 40;

export const MEMORY_NEAR_DUPLICATE_CANDIDATES = 5;

export const MEMORY_NEAR_DUPLICATE_RANKING_SCORE_THRESHOLD = 0.5;

export const MEMORY_NEAR_DUPLICATE_JACCARD = 0.6;

export const MEMORY_NO_EXPIRY_EPOCH_SECONDS = 4_102_444_800;

export const MEMORY_DECAY_FLOOR = 0.5;

export const MEMORY_DECAY_CEILING = 1.25;

export const MEMORY_USE_BONUS_PER_USE = 0.02;

export const MEMORY_USE_BONUS_MAX_USES = 5;

export const MEMORY_ENTITY_BOOST_WEIGHT = 0.5;

export const MEMORY_SALIENCE_BOOST = 0.05;

export const MEMORY_ENTITY_QUERY_LIMIT = 24;

export const MEMORY_QUERY_ENTITY_MAX = 8;

export const MEMORY_ENTITY_QUERY_HIT_LIMIT = 16;

export const MEMORY_RELATION_LIMIT = 12;

export const MEMORY_ENTITY_RELATION_LIMIT = 50;

export const MEMORY_RELATION_WALK_LIMIT = 60;

export const MEMORY_RELATION_WALK_FRONTIER = 8;

export const MEMORY_PROVENANCE_PREVIEW = 3;

export const MEMORY_HOP_SEED_HITS = 6;

export const MEMORY_HOP_SEED_LIMIT = 8;

export const MEMORY_HOP_RELATION_LIMIT = 40;

export const MEMORY_HOP_NEIGHBOUR_LIMIT = 8;

export const MEMORY_HOP_FILTER_LIMIT = 12;

export const MEMORY_HOP_SCORE_PENALTY = 0.75;

export const MEMORY_HOP_SKIP_SCORE = 0.9;

export const MEMORY_HOP_TIMEOUT = Duration.millis(700);

export const MEMORY_HOP_MAX_SHARE = 0.25;

export const MEMORY_JOIN_ENTITY_LIMIT = 100;

export const MEMORY_KEYWORD_LEG_HIT_LIMIT = 16;

export const MEMORY_KEYWORD_LEG_SCORE_PENALTY = 0.85;

export const MEMORY_CROSS_SCOPE_JACCARD = 0.8;

export const ENTITIES_INDEX_UID = "entities";

export const ENTITY_EMBEDDER = EMBEDDER_NAME_BY_INDEX.entities;

export const MEMORY_ENTITY_INDEX_LOOKUPS = 6;

export const MEMORY_ENTITY_INDEX_SEMANTIC_RATIO = 0.5;

export const MEMORY_ENTITY_ALIAS_NAME_LIMIT = 24;

export const MEMORY_ENTITY_INDEX_SCORE_THRESHOLD = 0.6;

export const MEMORY_RETRIEVAL_ATTRIBUTES = [
  "createdAt",
  "entities",
  "id",
  "kind",
  "lastUsedAt",
  "salience",
  "scopeKey",
  "scopeKind",
  "status",
  "text",
  "useCount",
  "validUntil",
];

export { MEMORY_RECENCY_HALF_LIFE_DAYS };
