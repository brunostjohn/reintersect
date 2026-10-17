import type { Hit, MultiSearchParams, RecordAny } from "meilisearch";
import type { MemoryScope, MemorySubject } from "#schema/index";
import type { IndexedMemoryHit } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { MeilisearchError, MeilisearchSearchCause } from "@reintersect/effect/errors";
import { MeilisearchService } from "@reintersect/effect/services/meilisearch";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { MEMORY_ENTITY_QUERY_HIT_LIMIT } from "./constants";
import { findNeighbourEntities } from "./hop";
import { retrieveMemories } from "./retrieve";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const FABIA: MemorySubject = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;
const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;
const POSTGRES_MEMORY_ID = "hop-test-postgres-memory";
const CREATED_AT_EPOCH_SECONDS = Math.floor(Date.UTC(2026, 1, 1, 9) / 1000);
const NOW_MILLIS = Date.UTC(2026, 8, 16, 12);

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

const indexedHit = (id: string, overrides: Partial<IndexedMemoryHit>): IndexedMemoryHit => ({
  id,
  kind: "knowledge",
  scopeKind: "workspace",
  scopeKey: WORKSPACE_SCOPE_KEY,
  status: "current",
  text: "Indexed copy that hydration must replace",
  createdAt: CREATED_AT_EPOCH_SECONDS,
  validUntil: 4_102_444_800,
  entities: [],
  salience: "useful",
  lastUsedAt: 0,
  useCount: 0,
  _rankingScore: 0.5,
  ...overrides,
});

interface SeedRelationOptions {
  readonly memoryId: string;
  readonly object: string;
  readonly scopeKey: string;
  readonly subject: string;
}

const seedRelation = Effect.fn("hop.test.seedRelation")(function* ({
  memoryId,
  object,
  scopeKey,
  subject,
}: SeedRelationOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryRelation.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey,
      memoryId,
      subjectName: subject,
      subjectNormalized: subject.toLowerCase(),
      relation: "depends_on",
      objectName: object,
      objectNormalized: object.toLowerCase(),
    },
    select: { id: true },
  });
});

const seedPostgresMemory = Effect.fn("hop.test.seedPostgresMemory")(function* () {
  const db = yield* PrismaService;

  return yield* db.agentMemory.create({
    data: {
      id: POSTGRES_MEMORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: WORKSPACE_SCOPE_KEY,
      kind: "knowledge",
      text: "Postgres holds the replica Zero reads from.",
      contentHash: POSTGRES_MEMORY_ID,
      extractionVersion: "test",
    },
    select: { id: true },
  });
});

const hopLeg = (params: MultiSearchParams) =>
  params.queries.some((query) => String(query.filter).includes('"postgres"'));

const unreachableIndex = Effect.fail(
  new MeilisearchError({
    cause: new MeilisearchSearchCause({
      originalError: Option.none(),
      message: "Failed to search Meilisearch indexes",
    }),
  }),
);

type HopLegHits = ReadonlyArray<RecordAny> | "failing";

const hopLegResponse = <Document extends RecordAny>(
  meilisearch: MeilisearchService,
  params: MultiSearchParams,
  hopHits: HopLegHits,
) =>
  hopHits === "failing"
    ? unreachableIndex
    : Effect.map(meilisearch.multiSearch<Document>(params), (response) => ({
        results: response.results.map((result) => ({
          ...result,
          hits: [...hopHits] as Hit<Document>[],
        })),
      }));

const withHopLeg = <A, E, R>(effect: Effect.Effect<A, E, R>, hopHits: HopLegHits) =>
  Effect.flatMap(MeilisearchService, (meilisearch) =>
    Effect.provideService(effect, MeilisearchService, {
      ...meilisearch,
      multiSearch: <Document extends RecordAny>(params: MultiSearchParams) =>
        hopLeg(params)
          ? hopLegResponse<Document>(meilisearch, params, hopHits)
          : meilisearch.multiSearch<Document>(params),
    }),
  );

const zeroHit = indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {
  entities: ["zero"],
  _rankingScore: 0.6,
});
const postgresHit = indexedHit(POSTGRES_MEMORY_ID, { entities: ["postgres"], _rankingScore: 0.6 });

describe("retrieveMemories with one hop", () => {
  it.effect(
    "follows the names in the first hits through their relations to a second query",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedPostgresMemory();
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          object: "Postgres",
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Zero",
        });
        yield* meilisearch.setSearchResponses([[zeroHit]]);

        const memories = yield* withHopLeg(
          retrieveMemories({
            hops: 1,
            keywordOnly: true,
            query: "what does the sync engine read from",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          [postgresHit],
        );
        const requests = yield* meilisearch.getSearchRequests;

        expect(memories.map(({ id, hop }) => [id, hop])).toStrictEqual([
          [REINTERSECT_WORKSPACE_MEMORY_ID, 0],
          [POSTGRES_MEMORY_ID, 1],
        ]);
        expect(requests).toHaveLength(2);
        expect(String(requests[1]?.filter)).toContain('entities IN ["postgres","zero"]');
        expect(requests[1]?.limit).toBe(MEMORY_ENTITY_QUERY_HIT_LIMIT);
        expect(requests[1]?.q).toBe("postgres zero");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "searches the hop by keyword even when the turn itself is hybrid",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          object: "Postgres",
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Zero",
        });
        yield* meilisearch.setSearchResponses([[zeroHit]]);

        yield* withHopLeg(
          retrieveMemories({
            hops: 1,
            keywordOnly: false,
            query: "what does the sync engine read from",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          [postgresHit],
        );
        const requests = yield* meilisearch.getSearchRequests;
        const hop = requests.find((request) => String(request.filter).includes("entities IN"));

        expect(requests.find((request) => request.hybrid !== undefined)).toBeDefined();
        expect(hop?.hybrid).toBeUndefined();
        expect(hop?.matchingStrategy).toBe("frequency");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a fact found by both hops at its first-hop rank",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedPostgresMemory();
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          object: "Postgres",
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Zero",
        });
        yield* meilisearch.setSearchResponses([[zeroHit, postgresHit]]);

        const memories = yield* withHopLeg(
          retrieveMemories({
            hops: 1,
            keywordOnly: true,
            query: "what does the sync engine read from",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          [postgresHit],
        );

        expect(memories.map(({ hop }) => hop)).toStrictEqual([0, 0]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the first hits when the hop query cannot be served",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          object: "Postgres",
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Zero",
        });
        yield* meilisearch.setSearchResponses([[zeroHit]]);

        const memories = yield* withHopLeg(
          retrieveMemories({
            hops: 1,
            keywordOnly: true,
            query: "what does the sync engine read from",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          "failing",
        );

        expect(memories.map(({ id, hop }) => [id, hop])).toStrictEqual([
          [REINTERSECT_WORKSPACE_MEMORY_ID, 0],
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "does not hop when the first hits already fill the limit with strong matches",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([
          [
            indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {
              entities: ["zero"],
              _rankingScore: 0.95,
            }),
          ],
        ]);

        yield* retrieveMemories({
          hops: 1,
          keywordOnly: true,
          limit: 1,
          query: "what does the sync engine read from",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(yield* meilisearch.getSearchRequests).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "does not hop when no first hit names anything",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        yield* retrieveMemories({
          hops: 1,
          keywordOnly: true,
          query: "what does the sync engine read from",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(yield* meilisearch.getSearchRequests).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "searches the names themselves when they have no recorded relations",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[zeroHit]]);

        yield* retrieveMemories({
          hops: 1,
          keywordOnly: true,
          query: "what does the sync engine read from",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });
        const requests = yield* meilisearch.getSearchRequests;

        expect(requests).toHaveLength(2);
        expect(String(requests[1]?.filter)).toContain('entities IN ["zero"]');
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("retrieveMemories hop share", () => {
  it.effect(
    "lets graph-reached facts fill only a quarter of the returned set",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedPostgresMemory();
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          object: "Postgres",
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Zero",
        });
        yield* meilisearch.setSearchResponses([[zeroHit]]);

        const memories = yield* withHopLeg(
          retrieveMemories({
            hops: 1,
            keywordOnly: true,
            limit: 1,
            query: "what does the sync engine read from",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          [postgresHit],
        );

        expect(memories.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("findNeighbourEntities", () => {
  it.effect(
    "returns the other end of every current relation on the names, without the names",
    () =>
      Effect.gen(function* () {
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          object: "Postgres",
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Zero",
        });

        const neighbours = yield* findNeighbourEntities({
          names: ["zero"],
          nowMillis: NOW_MILLIS,
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(neighbours).toStrictEqual(["postgres"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never reaches through a relation on a memory the caller cannot see",
    () =>
      Effect.gen(function* () {
        yield* seedRelation({
          memoryId: BRUNO_MEMORY_ID,
          object: "Ines",
          scopeKey: MEMBER_SCOPE_KEY,
          subject: "Bruno St John",
        });

        const own = yield* findNeighbourEntities({
          names: ["bruno st john"],
          nowMillis: NOW_MILLIS,
          scopes: [MEMBER_SCOPE],
          subject: BRUNO,
        });
        const other = yield* findNeighbourEntities({
          names: ["bruno st john"],
          nowMillis: NOW_MILLIS,
          scopes: [MEMBER_SCOPE],
          subject: FABIA,
        });

        expect(own).toStrictEqual(["ines"]);
        expect(other).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
