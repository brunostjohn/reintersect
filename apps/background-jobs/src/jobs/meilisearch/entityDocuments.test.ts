import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { loadEntityDocumentRows } from "./entityDocumentRows";
import {
  decodeEntityDocumentId,
  entityDocumentId,
  loadEntityDocuments,
  loadEntityDocumentsPage,
  loadEntityKeysForMemories,
  loadLiveEntityDocumentIds,
} from "./entityDocuments";

const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;
const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;

const ZERO = {
  organizationId: REINTERSECT_ORG_ID,
  scopeKey: WORKSPACE_SCOPE_KEY,
  normalizedName: "zero",
};

const testLayer = createAllDbsLayer({ seed: true });

const seedEntity = (memoryId: string, scopeKey: string, name: string, type: "system" | "person") =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryEntity.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey,
        memoryId,
        name,
        normalizedName: name.toLowerCase(),
        type,
      },
      select: { id: true },
    }),
  );

const seedAlias = (memoryId: string, scopeKey: string, alias: string, canonical: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryEntityAlias.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey,
        memoryId,
        alias,
        aliasNormalized: alias.toLowerCase(),
        canonicalName: canonical,
        canonicalNormalized: canonical.toLowerCase(),
        source: "extraction",
      },
      select: { id: true },
    }),
  );

describe("entityDocumentId", () => {
  it("round-trips through a Meilisearch-safe id", () => {
    const id = entityDocumentId(ZERO);

    expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeEntityDocumentId(id)).toStrictEqual(Option.some(ZERO));
    expect(Option.isNone(decodeEntityDocumentId("not-an-entity-id"))).toBe(true);
  });
});

describe("loadEntityDocuments", () => {
  it.effect(
    "carries the names a current relation links it to",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedEntity(REINTERSECT_WORKSPACE_MEMORY_ID, WORKSPACE_SCOPE_KEY, "Zero", "system");
        yield* db.agentMemoryRelation.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: WORKSPACE_SCOPE_KEY,
            memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
            subjectNormalized: "zero",
            subjectName: "Zero",
            relation: "reads_from",
            objectNormalized: "postgres",
            objectName: "Postgres",
          },
        });

        const { documents } = yield* loadEntityDocuments([ZERO]);

        expect(documents[0]?.neighbours).toStrictEqual(["postgres"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "carries the aliases recorded for the name",
    () =>
      Effect.gen(function* () {
        yield* seedEntity(REINTERSECT_WORKSPACE_MEMORY_ID, WORKSPACE_SCOPE_KEY, "Zero", "system");
        yield* seedAlias(
          REINTERSECT_WORKSPACE_MEMORY_ID,
          WORKSPACE_SCOPE_KEY,
          "The sync engine",
          "Zero",
        );

        const { documents } = yield* loadEntityDocuments([ZERO]);

        expect(documents[0]?.aliases).toStrictEqual(["the sync engine"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "builds one document per name with the memory's text as its gloss",
    () =>
      Effect.gen(function* () {
        yield* seedEntity(REINTERSECT_WORKSPACE_MEMORY_ID, WORKSPACE_SCOPE_KEY, "Zero", "system");

        const { documents, deadIds } = yield* loadEntityDocuments([
          ZERO,
          { ...ZERO, normalizedName: "nobody" },
        ]);

        expect(documents).toHaveLength(1);
        expect(documents[0]).toMatchObject({
          id: entityDocumentId(ZERO),
          orgId: REINTERSECT_ORG_ID,
          scopeKey: WORKSPACE_SCOPE_KEY,
          scopeKind: "workspace",
          name: "Zero",
          normalizedName: "zero",
          type: "system",
          memberId: null,
          aliases: [],
          gloss: "The workspace calls its sync engine Zero.",
          memoryCount: 1,
        });
        expect(deadIds).toStrictEqual([entityDocumentId({ ...ZERO, normalizedName: "nobody" })]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "pages every current entity and reports which indexed ids are still live",
    () =>
      Effect.gen(function* () {
        yield* seedEntity(REINTERSECT_WORKSPACE_MEMORY_ID, WORKSPACE_SCOPE_KEY, "Zero", "system");
        yield* seedEntity(BRUNO_MEMORY_ID, MEMBER_SCOPE_KEY, "Bruno St John", "person");

        const page = yield* loadEntityDocumentsPage(Option.none());
        const live = yield* loadLiveEntityDocumentIds([
          entityDocumentId(ZERO),
          entityDocumentId({ ...ZERO, normalizedName: "gone" }),
          "garbage",
        ]);

        expect(page.documents.map(({ normalizedName }) => normalizedName)).toStrictEqual([
          "bruno st john",
          "zero",
        ]);
        expect(Option.isNone(page.nextCursor)).toBe(true);
        expect(live).toStrictEqual([entityDocumentId(ZERO)]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("loadEntityKeysForMemories", () => {
  it.effect(
    "loads the names every memory in the batch carries",
    () =>
      Effect.gen(function* () {
        yield* seedEntity(REINTERSECT_WORKSPACE_MEMORY_ID, WORKSPACE_SCOPE_KEY, "Zero", "system");
        yield* seedEntity(BRUNO_MEMORY_ID, MEMBER_SCOPE_KEY, "Bruno St John", "person");

        const keys = yield* loadEntityKeysForMemories([
          REINTERSECT_WORKSPACE_MEMORY_ID,
          BRUNO_MEMORY_ID,
        ]);

        expect(keys).toHaveLength(2);
        expect(keys).toEqual(
          expect.arrayContaining([
            ZERO,
            {
              organizationId: REINTERSECT_ORG_ID,
              scopeKey: MEMBER_SCOPE_KEY,
              normalizedName: "bruno st john",
            },
          ]),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("entity summary aggregation", () => {
  it.effect(
    "keeps exact counts and representative values without hydrating all memory texts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const template = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: REINTERSECT_WORKSPACE_MEMORY_ID },
        });
        const copies = Array.from({ length: 300 }, (_, index) => ({
          ...template,
          id: `summary-${index}`,
          contentHash: `summary-${index}`,
          text: index === 1 ? "🦊".repeat(300) : `detail ${index}`,
          salience: index === 1 ? ("core" as const) : ("detail" as const),
          updatedAt: new Date(1_700_000_000_000 + index * 1000),
          createdAt: new Date(1_700_000_000_000 + index * 1000),
        }));
        yield* db.agentMemory.createMany({ data: copies });
        yield* db.agentMemoryEntity.createMany({
          data: copies.map((memory, index) => ({
            id: `entity-${index}`,
            organizationId: ZERO.organizationId,
            scopeKey: ZERO.scopeKey,
            memoryId: memory.id,
            name: index === 299 ? "ZERO" : "Zero",
            normalizedName: "zero",
            type: index === 299 ? ("product" as const) : ("system" as const),
            memberId: index === 1 ? BRUNO_MEMBER_ID : null,
            createdAt: memory.createdAt,
          })),
        });
        yield* seedEntity(BRUNO_MEMORY_ID, MEMBER_SCOPE_KEY, "Zero", "person");
        const { documents } = yield* loadEntityDocuments([ZERO]);
        expect(documents).toHaveLength(1);
        expect(documents[0]).toMatchObject({
          memoryCount: 300,
          name: "ZERO",
          type: "system",
          memberId: BRUNO_MEMBER_ID,
          gloss: "🦊".repeat(200),
          updatedAt: 1_700_000_299,
        });
        yield* db.agentMemory.update({
          where: { id: "summary-1" },
          data: { forgottenAt: new Date() },
        });
        yield* db.agentMemory.update({
          where: { id: "summary-299" },
          data: { supersededAt: new Date() },
        });
        yield* db.agentMemory.update({
          where: { id: "summary-298" },
          data: { retiredAt: new Date() },
        });
        const refreshed = yield* loadEntityDocuments([ZERO]);
        expect(refreshed.documents[0]).toMatchObject({
          memoryCount: 297,
          name: "Zero",
          type: "system",
          memberId: null,
          gloss: "detail 297",
          updatedAt: 1_700_000_297,
        });
        yield* db.agentMemory.updateMany({
          where: { id: { in: copies.map(({ id }) => id) } },
          data: { forgottenAt: new Date() },
        });
        expect(yield* loadEntityDocuments([ZERO])).toEqual({
          documents: [],
          deadIds: [entityDocumentId(ZERO)],
        });
        expect(yield* loadLiveEntityDocumentIds([entityDocumentId(ZERO)])).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

it.effect(
  "summarizes 32,000 mentions into one database result row",
  () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.$executeRaw(Prisma.sql`
      INSERT INTO "AgentMemory" (id, "organizationId", "scopeKind", "scopeKey", kind, text, "contentHash", "updatedAt")
      SELECT 'large-memory-' || n, ${ZERO.organizationId}, 'workspace', ${ZERO.scopeKey}, 'knowledge',
        repeat('large memory text ', 30), 'large-hash-' || n, timestamp '2026-01-01'
      FROM generate_series(1, 32000) AS n
    `);
      yield* db.$executeRaw(Prisma.sql`
      INSERT INTO "AgentMemoryEntity" (id, "organizationId", "scopeKey", "memoryId", name, "normalizedName", type)
      SELECT 'large-entity-' || n, ${ZERO.organizationId}, ${ZERO.scopeKey}, 'large-memory-' || n,
        'Zero', 'zero', 'system' FROM generate_series(1, 32000) AS n
    `);
      yield* db.$executeRaw(Prisma.sql`ANALYZE "AgentMemory", "AgentMemoryEntity"`);
      const rows = yield* loadEntityDocumentRows([ZERO]);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.memoryCount).toBe(32_000);
      expect(JSON.stringify(rows).length).toBeLessThan(1500);
    }).pipe(Effect.provide(testLayer)),
  { timeout: 60_000 },
);
