import type { MemoryScope } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { Effect } from "effect";
import { ENTITIES_INDEX_UID, MEMORY_ENTITY_INDEX_SCORE_THRESHOLD } from "./constants";
import { searchEntityIndex } from "./entityIndex";

const ORG_ID = "org-1";
const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: ORG_ID };

describe("searchEntityIndex", () => {
  it.effect(
    "asks the entities index once per name and keeps the best hit above the threshold",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setEntitySearchResponses([
          [{ normalizedName: "meilisearch", _rankingScore: 0.91 }],
          [],
        ]);

        const matches = yield* searchEntityIndex({
          keywordOnly: true,
          names: ["the search index", "nobody"],
          organizationId: ORG_ID,
          scopes: [WORKSPACE_SCOPE],
        });
        const requests = yield* meilisearch.getEntitySearchRequests;

        expect(matches).toStrictEqual([
          { name: "the search index", normalizedName: "meilisearch", score: 0.91 },
        ]);
        expect(requests).toHaveLength(2);
        expect(requests[0]).toMatchObject({
          indexUid: ENTITIES_INDEX_UID,
          q: "the search index",
          limit: 1,
          rankingScoreThreshold: MEMORY_ENTITY_INDEX_SCORE_THRESHOLD,
        });
        expect(String(requests[0]?.filter)).toContain(`orgId = "${ORG_ID}"`);
        expect(String(requests[0]?.filter)).toContain(`workspace:${ORG_ID}`);
        expect(requests[0]?.hybrid).toBeUndefined();
      }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("searches by meaning when the caller is not keyword-only", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setEntitySearchResponses([[]]);
      yield* searchEntityIndex({
        keywordOnly: false,
        names: ["our sync engine"],
        organizationId: ORG_ID,
        scopes: [WORKSPACE_SCOPE],
      });

      const requests = yield* meilisearch.getEntitySearchRequests;

      expect(requests[0]?.hybrid).toStrictEqual({
        embedder: "entities-text",
        semanticRatio: 0.5,
      });
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("asks nothing without names or scopes", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      expect(
        yield* searchEntityIndex({
          keywordOnly: true,
          names: [],
          organizationId: ORG_ID,
          scopes: [WORKSPACE_SCOPE],
        }),
      ).toStrictEqual([]);
      expect(
        yield* searchEntityIndex({
          keywordOnly: true,
          names: ["zero"],
          organizationId: ORG_ID,
          scopes: [],
        }),
      ).toStrictEqual([]);
      expect(yield* meilisearch.getEntitySearchRequests).toHaveLength(0);
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );
});
