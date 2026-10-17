import type { MemoryScope, MemorySubject } from "#schema/index";
import type { IndexedMemoryHit } from "#search/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { scopeKey } from "#schema/index";
import { AgentMemory } from "./service";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};
const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const CREATED_AT_EPOCH_SECONDS = Math.floor(Date.UTC(2026, 1, 1, 9) / 1000);

const WORKSPACE_HIT: IndexedMemoryHit = {
  id: REINTERSECT_WORKSPACE_MEMORY_ID,
  kind: "knowledge",
  scopeKind: "workspace",
  scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
  status: "current",
  text: "Indexed copy that hydration must replace",
  entities: [],
  salience: "useful",
  createdAt: CREATED_AT_EPOCH_SECONDS,
  lastUsedAt: 0,
  useCount: 0,
  validUntil: 4_102_444_800,
  _rankingScore: 0.8,
};

const serviceLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.merge(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

describe("AgentMemory", () => {
  it.effect(
    "retrieves from the scopes the caller holds",
    () =>
      Effect.gen(function* () {
        const memory = yield* AgentMemory;
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[WORKSPACE_HIT]]);

        const memories = yield* memory.retrieve({
          query: "what is the sync engine called",
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(memories).toHaveLength(1);
        expect(memories[0]?.text).toBe("The workspace calls its sync engine Zero.");
      }).pipe(Effect.provide(serviceLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "retrieves by keyword alone and leaves out a kept fact when asked to",
    () =>
      Effect.gen(function* () {
        const memory = yield* AgentMemory;
        const meilisearch = yield* MeilisearchTest;
        const db = yield* PrismaService;

        yield* meilisearch.setSearchResponses([[WORKSPACE_HIT]]);

        const options = {
          query: "what is the sync engine called",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        };
        const found = yield* memory.retrieveKeyword(options);

        yield* db.agentMemory.update({
          where: { id: REINTERSECT_WORKSPACE_MEMORY_ID },
          data: { keptAt: new Date("2026-09-24T10:00:00.000Z") },
        });

        const open = yield* memory.retrieveKeyword({ ...options, excludeKept: true });
        const requests = yield* meilisearch.getSearchRequests;

        expect(found.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
        expect(open).toStrictEqual([]);
        expect(requests.every((request) => request.hybrid === undefined)).toBe(true);
      }).pipe(Effect.provide(serviceLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads the relations recorded around a fact and around a name",
    () =>
      Effect.gen(function* () {
        const memory = yield* AgentMemory;
        const db = yield* PrismaService;

        yield* db.agentMemoryRelation.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
            subjectName: "Reintersect",
            subjectNormalized: "reintersect",
            relation: "uses",
            objectName: "Zero",
            objectNormalized: "zero",
          },
          select: { id: true },
        });

        const forMemories = yield* memory.relations.forMemories({
          memoryIds: [REINTERSECT_WORKSPACE_MEMORY_ID],
          subject: BRUNO,
        });
        const forEntity = yield* memory.relations.walk({
          depth: 1,
          entity: "Zero",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(forMemories.map(({ object }) => object)).toStrictEqual(["Zero"]);
        expect(forEntity.map(({ subject }) => subject)).toStrictEqual(["Reintersect"]);
      }).pipe(Effect.provide(serviceLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "forgets a fact and stops listing it",
    () =>
      Effect.gen(function* () {
        const memory = yield* AgentMemory;
        const db = yield* PrismaService;

        const currentIds = db.agentMemory
          .findMany({
            where: { scopeKey: scopeKey(MEMBER_SCOPE), forgottenAt: null },
            select: { id: true },
          })
          .pipe(Effect.map((rows) => rows.map(({ id }) => id)));

        expect(yield* currentIds).toContain(BRUNO_MEMORY_ID);

        expect(
          yield* memory.forget({
            memoryIds: [BRUNO_MEMORY_ID],
            reason: null,
            subject: BRUNO,
            surface: "settings",
          }),
        ).toStrictEqual([BRUNO_MEMORY_ID]);

        expect(yield* currentIds).not.toContain(BRUNO_MEMORY_ID);
      }).pipe(Effect.provide(serviceLayer)),
    { timeout: 60_000 },
  );
});
