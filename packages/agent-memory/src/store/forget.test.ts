import type { MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_CIRCLE_MEMORY_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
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
import { Effect } from "effect";
import { forgetMemories } from "./forget";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const AUSTIN: MemorySubject = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const FABIA: MemorySubject = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const forget = (subject: MemorySubject, memoryIds: ReadonlyArray<string>) =>
  forgetMemories({ memoryIds, reason: "Asked to forget it.", subject, surface: "agent_tool" });

const forgottenAt = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory
      .findUniqueOrThrow({
        where: { id: memoryId },
        select: { forgottenAt: true, forgottenByMemberId: true },
      })
      .pipe(Effect.map((row) => row)),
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
        relation: "works_on",
        objectNormalized: "zero",
        objectName: "Zero",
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

const aliasCount = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) => db.agentMemoryEntityAlias.count({ where: { memoryId } }));

const relationForgottenAt = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryRelation.findMany({ where: { memoryId }, select: { forgottenAt: true } }),
  );

const circleFactsRevision = Effect.flatMap(PrismaService, (db) =>
  db.agentMemoryScopeProfile.findUnique({
    where: {
      organizationId_scopeKey: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
      },
    },
    select: { factsRevision: true },
  }),
);

describe("forgetMemories", () => {
  it.effect(
    "tombstones a member's own fact and bumps nothing else",
    () =>
      Effect.gen(function* () {
        const forgotten = yield* forget(BRUNO, [BRUNO_MEMORY_ID]);

        expect(forgotten).toStrictEqual([BRUNO_MEMORY_ID]);

        const row = yield* forgottenAt(BRUNO_MEMORY_ID);

        expect(row.forgottenAt).not.toBeNull();
        expect(row.forgottenByMemberId).toBe(BRUNO_MEMBER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the alias rows of a forgotten fact",
    () =>
      Effect.gen(function* () {
        yield* seedAlias(BRUNO_MEMORY_ID, `member:${BRUNO_MEMBER_ID}`);

        expect(yield* aliasCount(BRUNO_MEMORY_ID)).toBe(1);
        expect(yield* forget(BRUNO, [BRUNO_MEMORY_ID])).toStrictEqual([BRUNO_MEMORY_ID]);
        expect(yield* aliasCount(BRUNO_MEMORY_ID)).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves another member's personal fact alone",
    () =>
      Effect.gen(function* () {
        expect(yield* forget(FABIA, [BRUNO_MEMORY_ID])).toStrictEqual([]);
        expect((yield* forgottenAt(BRUNO_MEMORY_ID)).forgottenAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "forgets the fact's relations with it",
    () =>
      Effect.gen(function* () {
        yield* seedRelation(BRUNO_MEMORY_ID, `member:${BRUNO_MEMBER_ID}`);

        expect(yield* forget(BRUNO, [BRUNO_MEMORY_ID])).toStrictEqual([BRUNO_MEMORY_ID]);

        const relations = yield* relationForgottenAt(BRUNO_MEMORY_ID);

        expect(relations).toHaveLength(1);
        expect(relations[0]?.forgottenAt).not.toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the relations of a fact it refused to forget",
    () =>
      Effect.gen(function* () {
        yield* seedRelation(BRUNO_MEMORY_ID, `member:${BRUNO_MEMBER_ID}`);

        expect(yield* forget(FABIA, [BRUNO_MEMORY_ID])).toStrictEqual([]);
        expect(yield* relationForgottenAt(BRUNO_MEMORY_ID)).toStrictEqual([{ forgottenAt: null }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a circle owner forget a circle fact and bumps that scope",
    () =>
      Effect.gen(function* () {
        const before = yield* circleFactsRevision;

        expect(yield* forget(BRUNO, [ALL_HANDS_CIRCLE_MEMORY_ID])).toStrictEqual([
          ALL_HANDS_CIRCLE_MEMORY_ID,
        ]);
        expect((yield* forgottenAt(ALL_HANDS_CIRCLE_MEMORY_ID)).forgottenAt).not.toBeNull();
        expect((yield* circleFactsRevision)?.factsRevision).toBe((before?.factsRevision ?? 0) + 1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a plain circle member",
    () =>
      Effect.gen(function* () {
        expect(yield* forget(FABIA, [ALL_HANDS_CIRCLE_MEMORY_ID])).toStrictEqual([]);
        expect((yield* forgottenAt(ALL_HANDS_CIRCLE_MEMORY_ID)).forgottenAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a workspace fact away from a plain member who neither wrote it nor is its subject",
    () =>
      Effect.gen(function* () {
        expect(yield* forget(FABIA, [REINTERSECT_WORKSPACE_MEMORY_ID])).toStrictEqual([]);
        expect((yield* forgottenAt(REINTERSECT_WORKSPACE_MEMORY_ID)).forgottenAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a workspace admin forget a workspace fact",
    () =>
      Effect.gen(function* () {
        expect(yield* forget(AUSTIN, [REINTERSECT_WORKSPACE_MEMORY_ID])).toStrictEqual([
          REINTERSECT_WORKSPACE_MEMORY_ID,
        ]);
        expect((yield* forgottenAt(REINTERSECT_WORKSPACE_MEMORY_ID)).forgottenAt).not.toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "lets the person a shared fact is about forget it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.update({
          where: { id: REINTERSECT_WORKSPACE_MEMORY_ID },
          data: { aboutMemberId: FABIA_MEMBER_ID },
        });

        expect(yield* forget(FABIA, [REINTERSECT_WORKSPACE_MEMORY_ID])).toStrictEqual([
          REINTERSECT_WORKSPACE_MEMORY_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "is a no-op the second time",
    () =>
      Effect.gen(function* () {
        expect(yield* forget(BRUNO, [BRUNO_MEMORY_ID])).toStrictEqual([BRUNO_MEMORY_ID]);
        expect(yield* forget(BRUNO, [BRUNO_MEMORY_ID])).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
