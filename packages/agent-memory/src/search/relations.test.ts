import type { MemoryScope, MemorySubject } from "#schema/index";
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
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, TestClock } from "effect";
import { exploreEntityRelations, findMemoryRelations } from "./relations";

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

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;
const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;

const testLayer = createAllDbsLayer({ seed: true });

interface SeedRelationOptions {
  readonly memoryId: string;
  readonly object: string;
  readonly relation: string;
  readonly scopeKey: string;
  readonly subject: string;
  readonly superseded?: boolean;
}

const seedRelation = Effect.fn("relations.test.seedRelation")(function* ({
  memoryId,
  object,
  relation,
  scopeKey,
  subject,
  superseded = false,
}: SeedRelationOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryRelation.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey,
      memoryId,
      subjectName: subject,
      subjectNormalized: subject.toLowerCase(),
      relation,
      objectName: object,
      objectNormalized: object.toLowerCase(),
      supersededAt: superseded ? new Date("2026-09-10T09:00:00.000Z") : null,
    },
    select: { id: true },
  });
});

const EXPIRED_MEMORY_ID = "mem0expiredoncallreint01";
const NOW_MILLIS = Date.UTC(2026, 8, 15, 9);

const seedExpiredWorkspaceMemory = Effect.fn("relations.test.seedExpiredWorkspaceMemory")(
  function* () {
    const db = yield* PrismaService;

    return yield* db.agentMemory.create({
      data: {
        id: EXPIRED_MEMORY_ID,
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "workspace",
        scopeKey: WORKSPACE_SCOPE_KEY,
        kind: "commitment",
        text: "Devin Park was on call for Meilisearch until 1 September 2026.",
        contentHash: EXPIRED_MEMORY_ID,
        validUntil: new Date(Date.UTC(2026, 8, 1)),
        extractionVersion: "test",
      },
      select: { id: true },
    });
  },
);

const seedWorkspaceRelation = seedRelation({
  memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
  scopeKey: WORKSPACE_SCOPE_KEY,
  subject: "Reintersect",
  relation: "uses",
  object: "Zero",
});

const seedMemberRelation = seedRelation({
  memoryId: BRUNO_MEMORY_ID,
  scopeKey: MEMBER_SCOPE_KEY,
  subject: "Bruno St John",
  relation: "lives_in",
  object: "Lisbon",
});

describe("findMemoryRelations", () => {
  it.effect(
    "keeps the rank order of the memories it was handed",
    () =>
      Effect.gen(function* () {
        yield* seedWorkspaceRelation;
        yield* seedMemberRelation;

        const memberFirst = yield* findMemoryRelations({
          memoryIds: [BRUNO_MEMORY_ID, REINTERSECT_WORKSPACE_MEMORY_ID],
          subject: BRUNO,
        });
        const workspaceFirst = yield* findMemoryRelations({
          memoryIds: [REINTERSECT_WORKSPACE_MEMORY_ID, BRUNO_MEMORY_ID],
          subject: BRUNO,
        });

        expect(memberFirst.map(({ subject }) => subject)).toStrictEqual([
          "Bruno St John",
          "Reintersect",
        ]);
        expect(workspaceFirst.map(({ subject }) => subject)).toStrictEqual([
          "Reintersect",
          "Bruno St John",
        ]);
        expect(memberFirst[0]?.scope).toStrictEqual(MEMBER_SCOPE);
        expect(memberFirst[1]).toMatchObject({
          relation: "uses",
          object: "Zero",
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          scope: WORKSPACE_SCOPE,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "honours the limit, asks nothing without ids, and leaves a superseded relation out",
    () =>
      Effect.gen(function* () {
        yield* seedWorkspaceRelation;
        yield* seedMemberRelation;
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Reintersect",
          relation: "deployed_with",
          object: "Railway",
          superseded: true,
        });

        const limited = yield* findMemoryRelations({
          limit: 1,
          memoryIds: [REINTERSECT_WORKSPACE_MEMORY_ID, BRUNO_MEMORY_ID],
          subject: BRUNO,
        });
        const all = yield* findMemoryRelations({
          memoryIds: [REINTERSECT_WORKSPACE_MEMORY_ID, BRUNO_MEMORY_ID],
          subject: BRUNO,
        });

        expect(limited).toHaveLength(1);
        expect(yield* findMemoryRelations({ memoryIds: [], subject: BRUNO })).toStrictEqual([]);
        expect(all.map(({ object }) => object)).toStrictEqual(["Zero", "Lisbon"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never serves the triples on a memory the caller cannot read",
    () =>
      Effect.gen(function* () {
        yield* seedWorkspaceRelation;
        yield* seedMemberRelation;

        const owner = yield* findMemoryRelations({
          memoryIds: [BRUNO_MEMORY_ID, REINTERSECT_WORKSPACE_MEMORY_ID],
          subject: BRUNO,
        });
        const other = yield* findMemoryRelations({
          memoryIds: [BRUNO_MEMORY_ID, REINTERSECT_WORKSPACE_MEMORY_ID],
          subject: FABIA,
        });

        expect(owner.map(({ memoryId }) => memoryId)).toStrictEqual([
          BRUNO_MEMORY_ID,
          REINTERSECT_WORKSPACE_MEMORY_ID,
        ]);
        expect(other.map(({ memoryId }) => memoryId)).toStrictEqual([
          REINTERSECT_WORKSPACE_MEMORY_ID,
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("exploreEntityRelations", () => {
  it.effect(
    "finds a name on either side of the triple and normalises what it is given",
    () =>
      Effect.gen(function* () {
        yield* seedWorkspaceRelation;

        const asObject = yield* exploreEntityRelations({
          entity: "Zero",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });
        const asSubject = yield* exploreEntityRelations({
          entity: "  Reintersect's  ",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(asObject.map(({ relation }) => relation)).toStrictEqual(["uses"]);
        expect(asSubject.map(({ object }) => object)).toStrictEqual(["Zero"]);
        expect(
          yield* exploreEntityRelations({
            entity: "   ",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never serves a relation on a memory the caller cannot read",
    () =>
      Effect.gen(function* () {
        yield* seedMemberRelation;

        const owner = yield* exploreEntityRelations({
          entity: "Lisbon",
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          subject: BRUNO,
        });
        const other = yield* exploreEntityRelations({
          entity: "Lisbon",
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          subject: FABIA,
        });

        expect(owner.map(({ memoryId }) => memoryId)).toStrictEqual([BRUNO_MEMORY_ID]);
        expect(other).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a triple whose memory has run past its validity date",
    () =>
      Effect.gen(function* () {
        yield* seedExpiredWorkspaceMemory();
        yield* seedRelation({
          memoryId: EXPIRED_MEMORY_ID,
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Devin Park",
          relation: "on_call_for",
          object: "Meilisearch",
        });
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Reintersect",
          relation: "uses",
          object: "Meilisearch",
        });
        yield* TestClock.setTime(NOW_MILLIS);

        const relations = yield* exploreEntityRelations({
          entity: "Meilisearch",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(relations.map(({ relation }) => relation)).toStrictEqual(["uses"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a superseded relation out and honours the limit",
    () =>
      Effect.gen(function* () {
        yield* seedWorkspaceRelation;
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Meilisearch",
          relation: "indexes",
          object: "Zero",
        });
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Reintersect",
          relation: "deployed_with",
          object: "Zero",
          superseded: true,
        });

        const current = yield* exploreEntityRelations({
          entity: "Zero",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect([...current.map(({ relation }) => relation)].sort()).toStrictEqual([
          "indexes",
          "uses",
        ]);
        expect(
          yield* exploreEntityRelations({
            entity: "Zero",
            limit: 1,
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
        ).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
