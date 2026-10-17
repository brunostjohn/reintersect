import type { MemoryScope } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { MEMORY_ENTITY_QUERY_LIMIT, MEMORY_QUERY_ENTITY_MAX } from "./constants";
import {
  confirmQueryEntities,
  possessivePhrases,
  queryEntityCandidates,
  resolveExplicitEntity,
} from "./entityQuery";

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;
const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

interface SeedEntityOptions {
  readonly memoryId: string;
  readonly name: string;
  readonly scopeKey: string;
  readonly type?: "person" | "system";
}

const seedEntity = Effect.fn("entityQuery.test.seedEntity")(function* ({
  memoryId,
  name,
  scopeKey,
  type = "system",
}: SeedEntityOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryEntity.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey,
      memoryId,
      name,
      normalizedName: name.toLowerCase(),
      type,
    },
    select: { id: true },
  });
});

interface SeedAliasOptions {
  readonly alias: string;
  readonly canonical: string;
  readonly memoryId: string;
  readonly scopeKey: string;
}

const seedAlias = Effect.fn("entityQuery.test.seedAlias")(function* ({
  alias,
  canonical,
  memoryId,
  scopeKey,
}: SeedAliasOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryEntityAlias.create({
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
  });
});

const seedPartnerAlias = Effect.gen(function* () {
  yield* seedEntity({ memoryId: BRUNO_MEMORY_ID, name: "Ines", scopeKey: MEMBER_SCOPE_KEY });
  yield* seedAlias({
    alias: "my partner",
    canonical: "Ines",
    memoryId: BRUNO_MEMORY_ID,
    scopeKey: MEMBER_SCOPE_KEY,
  });
});

const POPULAR_NAME_MEMORIES = 20;

const seedWorkspaceMemoriesCarrying = Effect.fn("entityQuery.test.seedWorkspaceMemoriesCarrying")(
  function* (name: string) {
    const db = yield* PrismaService;

    const ids = Array.from(
      { length: POPULAR_NAME_MEMORIES },
      (_, index) => `mem0entityquerycrowd${String(index).padStart(4, "0")}`,
    );

    yield* db.agentMemory.createMany({
      data: ids.map((id) => ({
        id,
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "workspace" as const,
        scopeKey: WORKSPACE_SCOPE_KEY,
        kind: "knowledge" as const,
        text: `${name} turns up in one more workspace fact.`,
        contentHash: id,
        extractionVersion: "test",
      })),
    });

    yield* db.agentMemoryEntity.createMany({
      data: ids.map((id) => ({
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: WORKSPACE_SCOPE_KEY,
        memoryId: id,
        name,
        normalizedName: name.toLowerCase(),
        type: "system" as const,
      })),
    });
  },
);

describe("queryEntityCandidates", () => {
  it("keeps the proper nouns and drops a stoplist opener", () => {
    expect(queryEntityCandidates("What does Reintersect call its sync engine?")).toStrictEqual([
      "reintersect",
    ]);
    expect(queryEntityCandidates("Does Bruno St John own Meilisearch?")).toStrictEqual([
      "bruno st john",
      "meilisearch",
    ]);
  });

  it("drops a sentence-initial question word or auxiliary", () => {
    expect(queryEntityCandidates("Which team did Priya move to?")).toStrictEqual(["priya"]);
    expect(queryEntityCandidates("Should Devin own Ledger?")).toStrictEqual(["devin", "ledger"]);
  });

  it("keeps a sentence-initial name that is not a starter word", () => {
    expect(queryEntityCandidates("Bruno St John moved to Lisbon.")).toStrictEqual([
      "bruno st john",
      "lisbon",
    ]);
  });

  it("reads quoted spans and identifiers", () => {
    const candidates = queryEntityCandidates(
      'The setup needs DATABASE_URL and packages/dev-stack, and they call it "Sixth Owner".',
    );

    expect(candidates).toContain("database_url");
    expect(candidates).toContain("packages/dev-stack");
    expect(candidates).toContain("sixth owner");
    expect(candidates).not.toContain("the");
  });

  it("drops tokens that start with a digit and stops a run at four words", () => {
    expect(queryEntityCandidates("2026 Roadmap")).toStrictEqual(["roadmap"]);
    expect(queryEntityCandidates("Devin Park Owns Every Single Billing Service")).toStrictEqual([
      "devin park owns every",
    ]);
  });

  it("caps the candidate list", () => {
    const text = Array.from({ length: MEMORY_ENTITY_QUERY_LIMIT + 6 }, (_, index) =>
      String.fromCodePoint(65 + (index % 26)).concat(`ntity${index}`),
    ).join(", ");

    expect(queryEntityCandidates(text)).toHaveLength(MEMORY_ENTITY_QUERY_LIMIT);
  });
});

describe("possessivePhrases", () => {
  it("emits every prefix of a possessive phrase up to three words", () => {
    expect(possessivePhrases("where did my partner say she wanted to go")).toStrictEqual([
      "my partner",
      "my partner say",
      "my partner say she",
    ]);
  });

  it("emits the thing phrases with their qualifier", () => {
    expect(possessivePhrases("who owns the billing thing and the search service")).toStrictEqual([
      "the billing thing",
      "the search service",
    ]);
  });

  it("normalises, dedupes and caps the phrases", () => {
    expect(
      possessivePhrases(
        "Our Billing Service and our billing service, my dog, my cat, my bird, my fish, my frog",
      ),
    ).toHaveLength(6);
    expect(possessivePhrases("Our Billing Service")).toStrictEqual([
      "our billing",
      "our billing service",
    ]);
  });

  it("ignores his, her and their", () => {
    expect(possessivePhrases("what does her manager think of their repo")).toStrictEqual([]);
  });
});

describe("confirmQueryEntities", () => {
  it.effect(
    "keeps only the names some memory in the caller's scopes carries",
    () =>
      Effect.gen(function* () {
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "Zero",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });
        yield* seedEntity({
          memoryId: BRUNO_MEMORY_ID,
          name: "Alfama",
          scopeKey: MEMBER_SCOPE_KEY,
        });

        const workspaceOnly = yield* confirmQueryEntities({
          names: ["zero", "alfama", "meilisearch"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [WORKSPACE_SCOPE],
        });
        const both = yield* confirmQueryEntities({
          names: ["zero", "alfama", "meilisearch"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
        });

        expect(workspaceOnly).toStrictEqual(["zero"]);
        expect([...both].sort()).toStrictEqual(["alfama", "zero"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "confirms the longer form of a first name and the first name of a full one",
    () =>
      Effect.gen(function* () {
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "Priya Natarajan",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });
        yield* seedEntity({ memoryId: BRUNO_MEMORY_ID, name: "Priya", scopeKey: MEMBER_SCOPE_KEY });

        const fromShort = yield* confirmQueryEntities({
          names: ["priya"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
        });
        const fromFull = yield* confirmQueryEntities({
          names: ["priya natarajan"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
        });

        expect([...fromShort].sort()).toStrictEqual(["priya", "priya natarajan"]);
        expect([...fromFull].sort()).toStrictEqual(["priya", "priya natarajan"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "widens only people's names when asked for people's forms",
    () =>
      Effect.gen(function* () {
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "Priya Natarajan",
          scopeKey: WORKSPACE_SCOPE_KEY,
          type: "person",
        });
        yield* seedEntity({ memoryId: BRUNO_MEMORY_ID, name: "Priya", scopeKey: MEMBER_SCOPE_KEY });
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "AI Entitlement Model",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });
        yield* seedEntity({ memoryId: BRUNO_MEMORY_ID, name: "AI", scopeKey: MEMBER_SCOPE_KEY });

        const confirmed = yield* confirmQueryEntities({
          nameForms: "people",
          names: ["priya", "ai"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
        });

        expect([...confirmed].sort()).toStrictEqual(["ai", "priya", "priya natarajan"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "confirms a name through an alias recorded in the caller's scopes",
    () =>
      Effect.gen(function* () {
        yield* seedPartnerAlias;

        const mine = yield* confirmQueryEntities({
          names: ["my partner"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
        });
        const theirs = yield* confirmQueryEntities({
          names: ["my partner"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [WORKSPACE_SCOPE],
        });

        expect(mine).toStrictEqual(["ines"]);
        expect(theirs).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never asks the index about a possessive phrase, which only an alias can resolve",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setEntitySearchResponses([[{ normalizedName: "bruno st john" }]]);

        const confirmed = yield* confirmQueryEntities({
          names: ["my old manager", "the search index"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
        });
        const requests = yield* meilisearch.getEntitySearchRequests;

        expect(confirmed).toStrictEqual(["bruno st john"]);
        expect(requests.map(({ q }) => q)).toStrictEqual(["the search index"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the entities index alone when it is switched off",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setEntitySearchResponses([[{ normalizedName: "zero" }]]);

        const confirmed = yield* confirmQueryEntities({
          entityIndex: false,
          names: ["the sync engine"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [WORKSPACE_SCOPE],
        });
        const explicit = yield* resolveExplicitEntity({
          entityIndex: false,
          name: "the sync engine",
          organizationId: REINTERSECT_ORG_ID,
          scopes: [WORKSPACE_SCOPE],
        });

        expect(confirmed).toStrictEqual([]);
        expect(explicit).toStrictEqual([]);
        expect(yield* meilisearch.getEntitySearchRequests).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "confirms every distinct name even when one of them is carried by many memories",
    () =>
      Effect.gen(function* () {
        yield* seedWorkspaceMemoriesCarrying("Zero");
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "Meilisearch",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });
        yield* seedEntity({
          memoryId: BRUNO_MEMORY_ID,
          name: "Alfama",
          scopeKey: MEMBER_SCOPE_KEY,
        });

        const confirmed = yield* confirmQueryEntities({
          names: ["zero", "meilisearch", "alfama"],
          organizationId: REINTERSECT_ORG_ID,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
        });

        expect([...confirmed].sort()).toStrictEqual(["alfama", "meilisearch", "zero"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "asks nothing without names or scopes and caps what it confirms",
    () =>
      Effect.gen(function* () {
        const names = Array.from(
          { length: MEMORY_QUERY_ENTITY_MAX + 4 },
          (_, index) => `system${index}`,
        );

        yield* Effect.forEach(
          names,
          (name) =>
            seedEntity({
              memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
              name,
              scopeKey: WORKSPACE_SCOPE_KEY,
            }),
          { discard: true },
        );

        expect(
          yield* confirmQueryEntities({
            names: [],
            organizationId: REINTERSECT_ORG_ID,
            scopes: [WORKSPACE_SCOPE],
          }),
        ).toStrictEqual([]);
        expect(
          yield* confirmQueryEntities({
            names,
            organizationId: REINTERSECT_ORG_ID,
            scopes: [],
          }),
        ).toStrictEqual([]);
        expect(
          yield* confirmQueryEntities({
            names,
            organizationId: REINTERSECT_ORG_ID,
            scopes: [WORKSPACE_SCOPE],
          }),
        ).toHaveLength(MEMORY_QUERY_ENTITY_MAX);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("resolveExplicitEntity", () => {
  it.effect(
    "resolves an explicit name through its alias before widening the match",
    () =>
      Effect.gen(function* () {
        yield* seedPartnerAlias;

        const resolved = yield* resolveExplicitEntity({
          name: "My Partner",
          organizationId: REINTERSECT_ORG_ID,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
        });

        expect(resolved).toStrictEqual(["ines"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  const resolve = (name: string) =>
    resolveExplicitEntity({
      name,
      organizationId: REINTERSECT_ORG_ID,
      scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
    });

  it.effect(
    "resolves a first name to the full name the workspace stores",
    () =>
      Effect.gen(function* () {
        yield* seedEntity({
          memoryId: BRUNO_MEMORY_ID,
          name: "Bruno St John",
          scopeKey: MEMBER_SCOPE_KEY,
        });

        expect(yield* resolve("Bruno")).toStrictEqual(["bruno st john"]);
        expect(yield* resolve("bruno")).toStrictEqual(["bruno st john"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps an exact name rather than the longer ones it opens",
    () =>
      Effect.gen(function* () {
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "Zero",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "Zero Cache",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });

        expect(yield* resolve("Zero")).toStrictEqual(["zero"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "matches a whole word inside a name and never part of one",
    () =>
      Effect.gen(function* () {
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "Reintersect Dashboard",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });
        yield* seedEntity({
          memoryId: BRUNO_MEMORY_ID,
          name: "Brunowski",
          scopeKey: MEMBER_SCOPE_KEY,
        });

        expect(yield* resolve("Dashboard")).toStrictEqual(["reintersect dashboard"]);
        expect(yield* resolve("Bruno")).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never lets an underscore in a name stand in for another character",
    () =>
      Effect.gen(function* () {
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "api-v2 gateway",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });

        const resolveStored = (name: string) =>
          resolveExplicitEntity({
            entityIndex: false,
            name,
            organizationId: REINTERSECT_ORG_ID,
            scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          });

        expect(yield* resolveStored("api_v2")).toStrictEqual([]);
        expect(yield* resolveStored("api-v2")).toStrictEqual(["api-v2 gateway"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "resolves nothing for a name no memory carries or without scopes",
    () =>
      Effect.gen(function* () {
        yield* seedEntity({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          name: "Meilisearch",
          scopeKey: WORKSPACE_SCOPE_KEY,
        });

        expect(yield* resolve("Postgres")).toStrictEqual([]);
        expect(yield* resolve("   ")).toStrictEqual([]);
        expect(
          yield* resolveExplicitEntity({
            name: "Meilisearch",
            organizationId: REINTERSECT_ORG_ID,
            scopes: [],
          }),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
