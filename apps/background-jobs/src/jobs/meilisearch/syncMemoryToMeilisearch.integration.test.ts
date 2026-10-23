import { expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { entityDocumentId, loadEntityDocuments } from "./entityDocuments";
import { syncMemoryToMeilisearch } from "./syncMemoryToMeilisearch";

const key = {
  organizationId: REINTERSECT_ORG_ID,
  scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
  normalizedName: "zero",
};
const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

it.effect(
  "skips unchanged entities, refreshes changed ones and removes entities from previous scopes",
  () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const search = yield* MeilisearchTest;

      yield* db.agentMemoryEntity.create({
        data: { ...key, memoryId: REINTERSECT_WORKSPACE_MEMORY_ID, name: "Zero", type: "system" },
      });
      const { documents } = yield* loadEntityDocuments([key]);
      yield* search.setEntitySearchResponses([documents]);
      yield* syncMemoryToMeilisearch({ memoryId: REINTERSECT_WORKSPACE_MEMORY_ID });
      expect((yield* search.getEntities).added).toHaveLength(0);
      expect((yield* search.getMemories).added).toHaveLength(1);

      yield* db.agentMemory.update({
        where: { id: REINTERSECT_WORKSPACE_MEMORY_ID },
        data: { text: "Updated description" },
      });
      yield* syncMemoryToMeilisearch({ memoryId: REINTERSECT_WORKSPACE_MEMORY_ID });
      expect((yield* search.getEntities).added).toHaveLength(1);
      expect((yield* search.getEntities).added[0]?.gloss).toBe("Updated description");

      yield* search.setSearchResponses([
        [{ orgId: key.organizationId, scopeKey: key.scopeKey, entities: [key.normalizedName] }],
      ]);
      const scopeKey = `member:${BRUNO_MEMBER_ID}`;
      yield* db.agentMemory.update({
        where: { id: REINTERSECT_WORKSPACE_MEMORY_ID },
        data: { scopeKind: "member", scopeKey, memberId: BRUNO_MEMBER_ID },
      });
      yield* db.agentMemoryEntity.updateMany({
        where: { memoryId: REINTERSECT_WORKSPACE_MEMORY_ID },
        data: { scopeKey },
      });
      yield* syncMemoryToMeilisearch({ memoryId: REINTERSECT_WORKSPACE_MEMORY_ID });
      expect((yield* search.getEntities).deleted).toContain(entityDocumentId(key));
      expect((yield* search.getEntities).added.at(-1)?.scopeKey).toBe(scopeKey);

      yield* search.setSearchResponses([
        [{ orgId: key.organizationId, scopeKey, entities: [key.normalizedName] }],
      ]);
      yield* db.agentMemory.delete({ where: { id: REINTERSECT_WORKSPACE_MEMORY_ID } });
      yield* syncMemoryToMeilisearch({ memoryId: REINTERSECT_WORKSPACE_MEMORY_ID });
      expect((yield* search.getEntities).deleted).toContain(entityDocumentId({ ...key, scopeKey }));
      expect((yield* search.getMemories).deleted).toContain(REINTERSECT_WORKSPACE_MEMORY_ID);
    }).pipe(Effect.provide(testLayer)),
  { timeout: 60_000 },
);
