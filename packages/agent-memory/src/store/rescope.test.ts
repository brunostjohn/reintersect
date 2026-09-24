import type { MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_CIRCLE_MEMORY_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { rescopeMemory } from "./rescope";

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

const CIRCLE_SCOPE = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
} as const;

const WORKSPACE_SCOPE = { kind: "workspace", organizationId: REINTERSECT_ORG_ID } as const;

const CIRCLE_SCOPE_KEY = `circle:${ALL_HANDS_TEAM_ID}`;

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;

const scopeColumns = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.findUniqueOrThrow({
      where: { id: memoryId },
      select: {
        scopeKind: true,
        scopeKey: true,
        memberId: true,
        teamId: true,
        aboutMemberId: true,
        kind: true,
        text: true,
      },
    }),
  );

const factsRevision = (scopeKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryScopeProfile.findUnique({
      where: { organizationId_scopeKey: { organizationId: REINTERSECT_ORG_ID, scopeKey } },
      select: { factsRevision: true },
    }),
  );

const seedEntity = (memoryId: string, scopeKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryEntity.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey,
        memoryId,
        name: "Zero",
        normalizedName: "zero",
        type: "system",
      },
      select: { id: true },
    }),
  );

const seedRelation = (memoryId: string, scopeKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryRelation.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey,
        memoryId,
        subjectNormalized: "bruno st john",
        subjectName: "Bruno St John",
        relation: "owns",
        objectNormalized: "billing",
        objectName: "billing",
      },
      select: { id: true },
    }),
  );

const seedAlias = (memoryId: string, scopeKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryEntityAlias.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey,
        memoryId,
        alias: "the sync engine",
        aliasNormalized: "the sync engine",
        canonicalName: "Zero",
        canonicalNormalized: "zero",
        source: "extraction",
      },
      select: { id: true },
    }),
  );

const graphScopeKeys = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.all({
      entities: db.agentMemoryEntity.findMany({ where: { memoryId }, select: { scopeKey: true } }),
      relations: db.agentMemoryRelation.findMany({
        where: { memoryId },
        select: { scopeKey: true },
      }),
      aliases: db.agentMemoryEntityAlias.count({ where: { memoryId } }),
    }),
  );

describe("rescopeMemory", () => {
  it.effect(
    "moves a member's own fact to a circle, stamps its subject and bumps both scopes",
    () =>
      Effect.gen(function* () {
        const memberBefore = yield* factsRevision(MEMBER_SCOPE_KEY);
        const circleBefore = yield* factsRevision(CIRCLE_SCOPE_KEY);

        const moved = yield* rescopeMemory({
          aboutMemberId: BRUNO_MEMBER_ID,
          memoryId: BRUNO_MEMORY_ID,
          scope: CIRCLE_SCOPE,
          subject: BRUNO,
        });

        expect(moved.kind).toBe("preference");
        expect(moved.previousScope).toStrictEqual({
          kind: "member",
          organizationId: REINTERSECT_ORG_ID,
          memberId: BRUNO_MEMBER_ID,
        });
        expect(moved.scope).toStrictEqual(CIRCLE_SCOPE);

        const row = yield* scopeColumns(BRUNO_MEMORY_ID);

        expect(row.scopeKind).toBe("circle");
        expect(row.scopeKey).toBe(CIRCLE_SCOPE_KEY);
        expect(row.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(row.memberId).toBeNull();
        expect(row.aboutMemberId).toBe(BRUNO_MEMBER_ID);
        expect(row.text).toBe("Bruno wants short answers with the code first.");
        expect((yield* factsRevision(MEMBER_SCOPE_KEY))?.factsRevision).toBe(
          (memberBefore?.factsRevision ?? 0) + 1,
        );
        expect((yield* factsRevision(CIRCLE_SCOPE_KEY))?.factsRevision).toBe(
          (circleBefore?.factsRevision ?? 0) + 1,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "moves the fact's entities and relations with it and drops its aliases",
    () =>
      Effect.gen(function* () {
        yield* seedEntity(BRUNO_MEMORY_ID, MEMBER_SCOPE_KEY);
        yield* seedRelation(BRUNO_MEMORY_ID, MEMBER_SCOPE_KEY);
        yield* seedAlias(BRUNO_MEMORY_ID, MEMBER_SCOPE_KEY);

        yield* rescopeMemory({
          aboutMemberId: null,
          memoryId: BRUNO_MEMORY_ID,
          scope: WORKSPACE_SCOPE,
          subject: BRUNO,
        });

        const graph = yield* graphScopeKeys(BRUNO_MEMORY_ID);
        const workspaceKey = `workspace:${REINTERSECT_ORG_ID}`;

        expect(graph.entities).toStrictEqual([{ scopeKey: workspaceKey }]);
        expect(graph.relations).toStrictEqual([{ scopeKey: workspaceKey }]);
        expect(graph.aliases).toBe(0);
        expect((yield* scopeColumns(BRUNO_MEMORY_ID)).aboutMemberId).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a memory that is not the member's own member-scope memory",
    () =>
      Effect.gen(function* () {
        const notMine = yield* Effect.flip(
          rescopeMemory({
            aboutMemberId: null,
            memoryId: BRUNO_MEMORY_ID,
            scope: WORKSPACE_SCOPE,
            subject: FABIA,
          }),
        );
        const alreadyShared = yield* Effect.flip(
          rescopeMemory({
            aboutMemberId: null,
            memoryId: ALL_HANDS_CIRCLE_MEMORY_ID,
            scope: WORKSPACE_SCOPE,
            subject: BRUNO,
          }),
        );

        expect(notMine._tag).toBe("MemoryNotFoundError");
        expect(alreadyShared._tag).toBe("MemoryNotFoundError");
        expect((yield* scopeColumns(BRUNO_MEMORY_ID)).scopeKind).toBe("member");
        expect((yield* scopeColumns(ALL_HANDS_CIRCLE_MEMORY_ID)).scopeKind).toBe("circle");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "points at the memory the target scope already holds with the same wording",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.create({
          data: {
            id: "mem0workspacetwinfact001",
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "workspace",
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            kind: "preference",
            text: "Bruno wants short answers with the code first.",
            contentHash: "c04e8b1f6a3d47529e0bd8137fa2c661",
          },
          select: { id: true },
        });

        const failure = yield* Effect.flip(
          rescopeMemory({
            aboutMemberId: null,
            memoryId: BRUNO_MEMORY_ID,
            scope: WORKSPACE_SCOPE,
            subject: BRUNO,
          }),
        );

        expect(failure._tag).toBe("MemoryAlreadyInScopeError");
        expect(failure).toMatchObject({ existingMemoryId: "mem0workspacetwinfact001" });
        expect((yield* scopeColumns(BRUNO_MEMORY_ID)).scopeKind).toBe("member");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
