import type { MemoryScope, MemorySubject } from "#schema/index";
import type { IndexedMemoryHit } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { findPeople } from "./findPeople";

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

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;
const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;

const INDEXER_MEMORY_ID = "mem0findpeopleindexer001";
const SEARCH_MEMORY_ID = "mem0findpeoplesearch0001";
const OUTSIDER_MEMORY_ID = "mem0findpeopleoutsider01";
const ABOUT_MEMORY_ID = "mem0findpeopleabout00001";
const PERSONAL_MEMORY_ID = "mem0findpeoplepersonal01";

const CREATED_AT_EPOCH_SECONDS = Math.floor(Date.UTC(2026, 8, 10, 9) / 1000);

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

interface SeedPersonFactOptions {
  readonly id: string;
  readonly memberId?: string;
  readonly aboutMemberId?: string;
  readonly kind?: "knowledge" | "personal";
  readonly person: string;
  readonly scopeKey?: string;
  readonly text: string;
}

const seedPersonFact = Effect.fn("findPeople.test.seedPersonFact")(function* ({
  id,
  memberId,
  aboutMemberId,
  kind = "knowledge",
  person,
  scopeKey = WORKSPACE_SCOPE_KEY,
  text,
}: SeedPersonFactOptions) {
  const db = yield* PrismaService;

  const member = scopeKey === MEMBER_SCOPE_KEY;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: member ? "member" : "workspace",
      scopeKey,
      memberId: member ? BRUNO_MEMBER_ID : null,
      kind,
      text,
      contentHash: id,
      aboutMemberId: aboutMemberId ?? null,
      extractionVersion: "test",
    },
    select: { id: true },
  });
  yield* db.agentMemoryEntity.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey,
      memoryId: id,
      name: person,
      normalizedName: person.toLowerCase(),
      type: "person",
      memberId: memberId ?? null,
    },
    select: { id: true },
  });
});

const seedPeople = Effect.fn("findPeople.test.seedPeople")(function* () {
  const db = yield* PrismaService;

  yield* seedPersonFact({
    id: INDEXER_MEMORY_ID,
    memberId: FABIA_MEMBER_ID,
    person: "Fabia Moretti",
    text: "Fabia keeps the search indexer running every morning.",
  });
  yield* seedPersonFact({
    id: SEARCH_MEMORY_ID,
    memberId: FABIA_MEMBER_ID,
    person: "Fabia Moretti",
    text: "Fabia wrote the ranking rules behind the workspace search.",
  });
  yield* seedPersonFact({
    id: OUTSIDER_MEMORY_ID,
    person: "Devin Park",
    text: "Devin Park from the vendor tunes the search cluster for us.",
  });
  yield* seedPersonFact({
    id: ABOUT_MEMORY_ID,
    aboutMemberId: BRUNO_MEMBER_ID,
    person: "Bruno St John",
    text: "Bruno reviews every change to the search pipeline.",
  });
  yield* seedPersonFact({
    id: PERSONAL_MEMORY_ID,
    kind: "personal",
    person: "Rosa Park",
    scopeKey: MEMBER_SCOPE_KEY,
    text: "Rosa Park is looking for a new flat near the search office.",
  });

  yield* db.agentMemoryRelation.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: WORKSPACE_SCOPE_KEY,
      memoryId: INDEXER_MEMORY_ID,
      subjectName: "Fabia Moretti",
      subjectNormalized: "fabia moretti",
      relation: "owns",
      objectName: "the search indexer",
      objectNormalized: "the search indexer",
    },
    select: { id: true },
  });
});

const hit = (id: string, score: number): IndexedMemoryHit => ({
  id,
  kind: "knowledge",
  scopeKind: "workspace",
  scopeKey: WORKSPACE_SCOPE_KEY,
  status: "current",
  text: "Indexed copy that hydration replaces",
  createdAt: CREATED_AT_EPOCH_SECONDS,
  validUntil: 4_102_444_800,
  entities: [],
  salience: "useful",
  lastUsedAt: 0,
  useCount: 0,
  _rankingScore: score,
});

const search = (ids: ReadonlyArray<readonly [string, number]>) =>
  Effect.flatMap(MeilisearchTest, (meilisearch) =>
    meilisearch.setSearchResponses([ids.map(([id, score]) => hit(id, score))]),
  );

const topic = "who looks after the search work here";

describe("findPeople", () => {
  it.effect(
    "groups the facts by the person they name and keeps the people who are not members",
    () =>
      Effect.gen(function* () {
        yield* seedPeople();
        yield* search([
          [INDEXER_MEMORY_ID, 0.9],
          [SEARCH_MEMORY_ID, 0.8],
          [OUTSIDER_MEMORY_ID, 0.7],
          [ABOUT_MEMORY_ID, 0.6],
        ]);

        const people = yield* findPeople({
          keywordOnly: true,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          subject: BRUNO,
          topic,
        });

        expect(people.map(({ name, memberId, member }) => ({ name, memberId, member }))).toEqual([
          { name: "Fabia Moretti", memberId: FABIA_MEMBER_ID, member: true },
          { name: "Devin Park", memberId: null, member: false },
          { name: "Bruno St John", memberId: BRUNO_MEMBER_ID, member: true },
        ]);
        expect(people[0]?.facts.map(({ id }) => id)).toStrictEqual([
          INDEXER_MEMORY_ID,
          SEARCH_MEMORY_ID,
        ]);
        expect(
          people[0]?.relations.map(({ relation, object }) => [relation, object]),
        ).toStrictEqual([["owns", "the search indexer"]]);
        expect(people[1]?.relations).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "excludes a member after grouping and identity resolution, before limiting people",
    () =>
      Effect.gen(function* () {
        yield* seedPeople();
        yield* search([
          [INDEXER_MEMORY_ID, 0.9],
          [SEARCH_MEMORY_ID, 0.8],
          [ABOUT_MEMORY_ID, 0.7],
          [OUTSIDER_MEMORY_ID, 0.6],
        ]);

        const people = yield* findPeople({
          excludeMemberIds: FABIA_MEMBER_ID,
          keywordOnly: true,
          limit: 2,
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
          topic,
        });

        expect(people.map(({ memberId }) => memberId)).toEqual([BRUNO_MEMBER_ID, null]);

        yield* search([
          [INDEXER_MEMORY_ID, 0.9],
          [ABOUT_MEMORY_ID, 0.8],
          [OUTSIDER_MEMORY_ID, 0.7],
        ]);

        const withoutMembers = yield* findPeople({
          excludeMemberIds: [FABIA_MEMBER_ID, BRUNO_MEMBER_ID],
          keywordOnly: true,
          limit: 1,
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
          topic,
        });

        expect(withoutMembers.map(({ memberId }) => memberId)).toEqual([null]);

        yield* search([[ABOUT_MEMORY_ID, 0.9]]);

        const withoutSelf = yield* findPeople({
          excludeMemberIds: BRUNO_MEMBER_ID,
          keywordOnly: true,
          limit: 2,
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
          topic,
        });

        expect(withoutSelf).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the personal facts out and asks nothing without a scope",
    () =>
      Effect.gen(function* () {
        yield* seedPeople();
        yield* search([[PERSONAL_MEMORY_ID, 0.9]]);

        const people = yield* findPeople({
          keywordOnly: true,
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          subject: BRUNO,
          topic,
        });
        const unscoped = yield* findPeople({
          keywordOnly: true,
          scopes: [],
          subject: BRUNO,
          topic,
        });

        expect(people).toStrictEqual([]);
        expect(unscoped).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
