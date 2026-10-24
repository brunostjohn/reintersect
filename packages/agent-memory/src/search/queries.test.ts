import type { MemoryScope } from "#schema/index";
import type { MemoryDedupFact } from "./types";
import { describe, expect, it } from "vitest";
import {
  ENTITIES_INDEX_UID,
  MEMORIES_INDEX_UID,
  MEMORY_DEDUP_CANDIDATES_PER_FACT,
  MEMORY_DEDUP_MAX_QUERIES,
  MEMORY_EMBEDDER,
  MEMORY_HYBRID_RANKING_SCORE_THRESHOLD,
  MEMORY_JOIN_ENTITY_LIMIT,
  MEMORY_KEYWORD_RANKING_SCORE_THRESHOLD,
  MEMORY_NEAR_DUPLICATE_CANDIDATES,
  MEMORY_NEAR_DUPLICATE_QUERY_LIMIT,
  MEMORY_NEAR_DUPLICATE_RANKING_SCORE_THRESHOLD,
  MEMORY_RETRIEVAL_LIMIT,
  MEMORY_RETRIEVAL_OVER_FETCH,
  MEMORY_SEMANTIC_RATIO,
} from "./constants";
import { joinEntityFilter } from "./filters";
import {
  buildDedupQueries,
  buildJoinEntityQuery,
  buildNearDuplicateQueries,
  buildRetrievalQuery,
} from "./queries";

const ORGANIZATION_ID = "org_2h9k";
const NOW_EPOCH_SECONDS = 1_770_000_000;

const SCOPES: ReadonlyArray<MemoryScope> = [
  { kind: "member", organizationId: ORGANIZATION_ID, memberId: "mem_41" },
  { kind: "workspace", organizationId: ORGANIZATION_ID },
];

const retrievalQuery = (keywordOnly: boolean) =>
  buildRetrievalQuery({
    keywordOnly,
    nowEpochSeconds: NOW_EPOCH_SECONDS,
    orgId: ORGANIZATION_ID,
    query: "how does the stack start",
    scopes: SCOPES,
  });

const fact = (text: string, scope: MemoryScope): MemoryDedupFact => ({
  kind: "knowledge",
  scope,
  text,
});

describe("buildRetrievalQuery", () => {
  it("searches the memories index with the over-fetched limit", () => {
    const query = retrievalQuery(false);

    expect(query.indexUid).toBe(MEMORIES_INDEX_UID);
    expect(query.q).toBe("how does the stack start");
    expect(query.limit).toBe(MEMORY_RETRIEVAL_LIMIT * MEMORY_RETRIEVAL_OVER_FETCH);
    expect(query.showRankingScore).toBe(true);
    expect(query.attributesToRetrieve).toContain("text");
  });

  it("runs hybrid with the memories embedder outside keyword-only mode", () => {
    const query = retrievalQuery(false);

    expect(query.hybrid).toStrictEqual({
      embedder: MEMORY_EMBEDDER,
      semanticRatio: MEMORY_SEMANTIC_RATIO,
    });
    expect(query.matchingStrategy).toBeUndefined();
    expect(query.rankingScoreThreshold).toBe(MEMORY_HYBRID_RANKING_SCORE_THRESHOLD);
  });

  it("falls back to last-word matching in keyword-only mode", () => {
    const query = retrievalQuery(true);

    expect(query.hybrid).toBeUndefined();
    expect(query.matchingStrategy).toBe("frequency");
    expect(query.rankingScoreThreshold).toBe(MEMORY_KEYWORD_RANKING_SCORE_THRESHOLD);
  });
});

describe("buildJoinEntityQuery", () => {
  it("asks the entities index for the busiest neighbours' ids alone, capped", () => {
    const options = { orgId: ORGANIZATION_ID, scopes: SCOPES, seeds: ["zero"] };

    expect(buildJoinEntityQuery(options)).toStrictEqual({
      indexUid: ENTITIES_INDEX_UID,
      q: "",
      filter: joinEntityFilter(options),
      sort: ["memoryCount:desc"],
      limit: MEMORY_JOIN_ENTITY_LIMIT,
      attributesToRetrieve: ["id"],
    });
  });
});

describe("buildDedupQueries", () => {
  it("builds one scoped query per fact", () => {
    const queries = buildDedupQueries({
      facts: [
        fact("The stack starts with pnpm stack", {
          kind: "workspace",
          organizationId: ORGANIZATION_ID,
        }),
        fact("Bruno prefers short answers", {
          kind: "member",
          organizationId: ORGANIZATION_ID,
          memberId: "mem_41",
        }),
      ],
      keywordOnly: false,
      orgId: ORGANIZATION_ID,
    });

    expect(queries).toHaveLength(2);
    expect(queries[0]?.filter).toContain(`scopeKey = "workspace:${ORGANIZATION_ID}"`);
    expect(queries[1]?.filter).toContain('scopeKey = "member:mem_41"');
    expect(queries[0]?.limit).toBe(MEMORY_DEDUP_CANDIDATES_PER_FACT);
    expect(queries.every(({ filter }) => !String(filter).includes("status"))).toBe(true);
  });

  it("caps the batch at the dedup query limit", () => {
    const facts = Array.from({ length: MEMORY_DEDUP_MAX_QUERIES + 5 }, (_, index) =>
      fact(`Fact number ${index}`, { kind: "workspace", organizationId: ORGANIZATION_ID }),
    );

    expect(buildDedupQueries({ facts, keywordOnly: true, orgId: ORGANIZATION_ID })).toHaveLength(
      MEMORY_DEDUP_MAX_QUERIES,
    );
  });
});

describe("buildNearDuplicateQueries", () => {
  it("asks the current rows of one scope with keywords alone", () => {
    const queries = buildNearDuplicateQueries({
      facts: [
        fact("Bruno St John moved to Lisbon in October 2026", {
          kind: "member",
          organizationId: ORGANIZATION_ID,
          memberId: "mem_41",
        }),
      ],
      organizationId: ORGANIZATION_ID,
    });

    expect(queries).toHaveLength(1);
    expect(queries[0]?.indexUid).toBe(MEMORIES_INDEX_UID);
    expect(queries[0]?.q).toBe("Bruno St John moved to Lisbon in October 2026");
    expect(queries[0]?.limit).toBe(MEMORY_NEAR_DUPLICATE_CANDIDATES);
    expect(queries[0]?.matchingStrategy).toBe("last");
    expect(queries[0]?.rankingScoreThreshold).toBe(MEMORY_NEAR_DUPLICATE_RANKING_SCORE_THRESHOLD);
    expect(queries[0]?.hybrid).toBeUndefined();
    expect(String(queries[0]?.filter)).toBe(
      `orgId = "${ORGANIZATION_ID}" AND scopeKey = "member:mem_41" AND status IN ["current", "forgotten"]`,
    );
  });

  it("caps the batch and leaves the rest of the facts unsearched", () => {
    const facts = Array.from({ length: MEMORY_NEAR_DUPLICATE_QUERY_LIMIT + 5 }, (_, index) =>
      fact(`Fact number ${index}`, { kind: "workspace", organizationId: ORGANIZATION_ID }),
    );

    expect(buildNearDuplicateQueries({ facts, organizationId: ORGANIZATION_ID })).toHaveLength(
      MEMORY_NEAR_DUPLICATE_QUERY_LIMIT,
    );
  });
});
