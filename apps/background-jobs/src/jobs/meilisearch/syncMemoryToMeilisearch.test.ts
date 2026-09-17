import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { syncMemoryToMeilisearch } from "./syncMemoryToMeilisearch";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");
const UPDATED_AT = new Date("2026-09-12T09:30:00.000Z");

const MEMORY_ROW = {
  createdAt: CREATED_AT,
  forgottenAt: null,
  id: "memory-1",
  kind: "knowledge",
  memberId: null,
  organizationId: "org-1",
  repositoryId: null,
  retiredAt: null,
  scopeKey: "circle:circle-1",
  scopeKind: "circle",
  supersededAt: null,
  teamId: "circle-1",
  text: "The Design circle reviews copy before it ships.",
  updatedAt: UPDATED_AT,
  validUntil: null,
  entities: [],
  lastUsedAt: null,
  salience: "useful",
  useCount: 0,
};

const ENTITY_ROW = {
  organizationId: "org-1",
  scopeKey: "circle:circle-1",
  name: "Design",
  normalizedName: "design",
  type: "organisation",
  memberId: null,
  createdAt: CREATED_AT,
  memory: {
    scopeKind: "circle",
    text: MEMORY_ROW.text,
    salience: "useful",
    updatedAt: UPDATED_AT,
  },
};

const makePrismaLayer = (memory: unknown, entities: ReadonlyArray<unknown> = []) =>
  Layer.succeed(PrismaService, {
    agentMemory: { findUnique: vi.fn(() => Effect.succeed(memory)) },
    agentMemoryEntity: { findMany: vi.fn(() => Effect.succeed(entities)) },
    agentMemoryEntityAlias: { findMany: vi.fn(() => Effect.succeed([])) },
    agentMemoryRelation: { findMany: vi.fn(() => Effect.succeed([])) },
  } as never);

const MissingRowsLayer = makePrismaLayer(null);

describe("syncMemoryToMeilisearch", () => {
  it.effect("indexes a stored memory", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncMemoryToMeilisearch({ memoryId: "memory-1" });

      expect((yield* meilisearch.getMemories).added).toEqual([
        expect.objectContaining({
          id: "memory-1",
          orgId: "org-1",
          scopeKey: "circle:circle-1",
          scopeKind: "circle",
          teamId: "circle-1",
          kind: "knowledge",
          kindLabel: "knowledge",
          status: "current",
          validUntil: 4_102_444_800,
        }),
      ]);
      expect((yield* meilisearch.getMemories).deleted).toEqual([]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0]);
    }).pipe(Effect.provide(Layer.mergeAll(makePrismaLayer(MEMORY_ROW), MeilisearchTestLayer))),
  );

  it.effect("refreshes the entity documents the memory names", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncMemoryToMeilisearch({ memoryId: "memory-1" });

      expect((yield* meilisearch.getEntities).added).toEqual([
        expect.objectContaining({
          orgId: "org-1",
          scopeKey: "circle:circle-1",
          scopeKind: "circle",
          name: "Design",
          normalizedName: "design",
          type: "organisation",
          gloss: MEMORY_ROW.text,
          memoryCount: 1,
        }),
      ]);
      expect((yield* meilisearch.getEntities).deleted).toEqual([]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(makePrismaLayer(MEMORY_ROW, [ENTITY_ROW]), MeilisearchTestLayer),
      ),
    ),
  );

  it.effect("removes a hard deleted memory", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncMemoryToMeilisearch({ memoryId: "memory-1" });

      expect((yield* meilisearch.getMemories).added).toEqual([]);
      expect((yield* meilisearch.getMemories).deleted).toEqual(["memory-1"]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0]);
    }).pipe(Effect.provide(Layer.mergeAll(MissingRowsLayer, MeilisearchTestLayer))),
  );

  it.effect("removes a memory the consolidation pass retired", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncMemoryToMeilisearch({ memoryId: "memory-1" });

      expect((yield* meilisearch.getMemories).added).toEqual([]);
      expect((yield* meilisearch.getMemories).deleted).toEqual(["memory-1"]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          makePrismaLayer({ ...MEMORY_ROW, retiredAt: UPDATED_AT }),
          MeilisearchTestLayer,
        ),
      ),
    ),
  );
});
