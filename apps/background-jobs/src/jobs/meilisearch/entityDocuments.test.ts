import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import {
  decodeEntityDocumentId,
  entityDocumentId,
  loadEntityDocuments,
  loadEntityDocumentsPage,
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
