import type { EntityDocumentKey } from "./entityDocuments";
import type { SearchMemory } from "./memoryDocuments";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer } from "effect";
import { vi } from "vitest";
import { entityDocumentId, loadEntityDocuments } from "./entityDocuments";
import { syncMemoriesToMeilisearch } from "./syncMemoriesToMeilisearch";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");
const UPDATED_AT = new Date("2026-09-12T09:30:00.000Z");
const SCOPE_KEY = "circle:circle-1";

const memoryRow = (id: string) =>
  ({
    createdAt: CREATED_AT,
    entities: [{ normalizedName: "design" }],
    forgottenAt: null,
    id,
    kind: "knowledge",
    lastUsedAt: null,
    memberId: null,
    organizationId: "org-1",
    repositoryId: null,
    retiredAt: null,
    salience: "useful",
    scopeKey: SCOPE_KEY,
    scopeKind: "circle",
    supersededAt: null,
    teamId: "circle-1",
    text: "The Design circle reviews copy before it ships.",
    updatedAt: UPDATED_AT,
    useCount: 0,
    validUntil: null,
  }) satisfies SearchMemory;

const entityKey = (normalizedName: string) => ({
  organizationId: "org-1",
  scopeKey: SCOPE_KEY,
  normalizedName,
});

const DESIGN = entityKey("design");
const ROADMAP = entityKey("roadmap");
const MANY_ENTITIES = Array.makeBy(501, (index) => entityKey(`entity-${index}`));

interface PrismaFixture {
  readonly memories: ReadonlyArray<SearchMemory>;
  readonly entityKeys: ReadonlyArray<EntityDocumentKey>;
  readonly liveEntities: ReadonlyArray<EntityDocumentKey>;
}

const makePrismaLayer = ({ memories, entityKeys, liveEntities }: PrismaFixture) =>
  Layer.succeed(PrismaService, {
    $queryRaw: vi.fn(() =>
      Effect.succeed(
        Array.map(liveEntities, (key) => ({
          ...key,
          scopeKind: "circle",
          name: key.normalizedName,
          type: "organisation",
          memberId: null,
          text: "The Design circle reviews copy before it ships.",
          memoryCount: 1,
          updatedAt: UPDATED_AT.getTime() / 1000,
        })),
      ),
    ),
    agentMemory: { findMany: vi.fn(() => Effect.succeed(memories)) },
    agentMemoryEntity: { findMany: vi.fn(() => Effect.succeed(entityKeys)) },
    agentMemoryEntityAlias: { findMany: vi.fn(() => Effect.succeed([])) },
    agentMemoryRelation: { findMany: vi.fn(() => Effect.succeed([])) },
  } as never);

describe("syncMemoriesToMeilisearch", () => {
  it.effect("syncs a batch with one search per index and one write per change", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const search = yield* MeilisearchTest;

      yield* search.setSearchResponses([
        [{ id: "memory-3", orgId: "org-1", scopeKey: SCOPE_KEY, entities: ["roadmap"] }],
      ]);
      yield* syncMemoriesToMeilisearch({ memoryIds: ["memory-1", "memory-2", "memory-3"] });

      expect(yield* search.getSearchRequests).toEqual([
        {
          indexUid: "memories",
          q: "",
          filter: 'id IN ["memory-1","memory-2","memory-3"]',
          limit: 3,
          attributesToRetrieve: ["id", "orgId", "scopeKey", "entities"],
        },
      ]);
      expect(yield* search.getEntitySearchRequests).toEqual([
        expect.objectContaining({
          indexUid: "entities",
          filter: `id IN ${JSON.stringify([entityDocumentId(DESIGN)])}`,
          limit: 1,
        }),
      ]);
      expect((yield* search.getMemories).added.map(({ id }) => id)).toEqual([
        "memory-1",
        "memory-2",
      ]);
      expect((yield* search.getMemories).deleted).toEqual(["memory-3"]);
      expect((yield* search.getEntities).added.map(({ id }) => id)).toEqual([
        entityDocumentId(DESIGN),
      ]);
      expect((yield* search.getEntities).deleted).toEqual([entityDocumentId(ROADMAP)]);
      expect(yield* search.getWaitedTaskUids).toEqual([0, 0, 0, 0]);
      expect(db.agentMemory.findMany).toHaveBeenCalledTimes(1);
      expect(db.agentMemoryEntity.findMany).toHaveBeenCalledTimes(1);
      expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          makePrismaLayer({
            memories: [memoryRow("memory-1"), memoryRow("memory-2")],
            entityKeys: [DESIGN, DESIGN],
            liveEntities: [DESIGN],
          }),
          MeilisearchTestLayer,
        ),
      ),
    ),
  );

  it.effect("dedupes repeated memory ids before searching and loading", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const search = yield* MeilisearchTest;

      yield* syncMemoriesToMeilisearch({ memoryIds: ["memory-1", "memory-1", "memory-2"] });

      expect(yield* search.getSearchRequests).toEqual([
        expect.objectContaining({ filter: 'id IN ["memory-1","memory-2"]', limit: 2 }),
      ]);
      expect(db.agentMemory.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ["memory-1", "memory-2"] } } }),
      );
      expect((yield* search.getMemories).added).toHaveLength(2);
      expect(yield* search.getWaitedTaskUids).toEqual([0]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          makePrismaLayer({
            memories: [memoryRow("memory-1"), memoryRow("memory-2")],
            entityKeys: [],
            liveEntities: [],
          }),
          MeilisearchTestLayer,
        ),
      ),
    ),
  );

  it.effect("does nothing for an empty batch", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const search = yield* MeilisearchTest;

      yield* syncMemoriesToMeilisearch({ memoryIds: [] });

      expect(yield* search.getSearchRequests).toEqual([]);
      expect(yield* search.getEntitySearchRequests).toEqual([]);
      expect((yield* search.getMemories).added).toEqual([]);
      expect((yield* search.getMemories).deleted).toEqual([]);
      expect(yield* search.getWaitedTaskUids).toEqual([]);
      expect(db.agentMemory.findMany).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          makePrismaLayer({ memories: [], entityKeys: [], liveEntities: [] }),
          MeilisearchTestLayer,
        ),
      ),
    ),
  );

  it.effect("compares more than 500 entity documents in one search split into queries", () =>
    Effect.gen(function* () {
      const search = yield* MeilisearchTest;

      const { documents } = yield* loadEntityDocuments(MANY_ENTITIES);
      yield* search.setEntitySearchResponses(Array.chunksOf(documents, 500));
      yield* syncMemoriesToMeilisearch({ memoryIds: ["memory-1"] });

      expect(Array.map(yield* search.getEntitySearchRequests, ({ limit }) => limit)).toEqual([
        500, 1,
      ]);
      expect((yield* search.getEntities).added).toEqual([]);
      expect((yield* search.getEntities).deleted).toEqual([]);
      expect((yield* search.getMemories).added).toHaveLength(1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          makePrismaLayer({
            memories: [memoryRow("memory-1")],
            entityKeys: MANY_ENTITIES,
            liveEntities: MANY_ENTITIES,
          }),
          MeilisearchTestLayer,
        ),
      ),
    ),
  );
});
