import { describe, expect, it } from "@effect/vitest";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  ALL_HANDS_TEAM_ID,
  agentMemoryAccessibleBy,
  agentMemoryDeletableBy,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect } from "effect";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { builder } from "#builder";
import { readableMemory, readableScopeProfile } from "#helpers/index";
import { dmPairOf } from "#mutations/dmExtras/rows";
import { dmExtrasQueries } from "#queries/dmExtras";
import { memoryQueries } from "#queries/memories";

const PAIR_MEMORY_ID = "pairmemory0000000000000001";

const PAIR_PROFILE_ID = "pairprofile000000000000001";

const pair = dmPairOf(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

const pairScopeKey = `pair:${pair.memberAId}:${pair.memberBId}`;

const seedPairMemory = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id: PAIR_MEMORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "pair",
      scopeKey: pairScopeKey,
      pairMemberAId: pair.memberAId,
      pairMemberBId: pair.memberBId,
      kind: "knowledge",
      text: "Bruno and Fabia settled on Thursday standups for the launch",
      contentHash: "pair-memory-hash",
      aboutMemberId: FABIA_MEMBER_ID,
    },
  });
  yield* db.agentMemoryScopeProfile.create({
    data: {
      id: PAIR_PROFILE_ID,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "pair",
      scopeKey: pairScopeKey,
      summary: "Bruno and Fabia talk about the launch",
    },
  });
});

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

const readableIds = (ctx: typeof BRUNO_CTX) =>
  runZQL(readableMemory(ctx)(builder.agentMemory)).pipe(Effect.map(ids));

describe("pair memory confidentiality", () => {
  it.effect(
    "never reaches readableMemory, even for the two people in the pair",
    () =>
      Effect.gen(function* () {
        yield* seedPairMemory;

        expect(yield* readableIds(BRUNO_CTX)).not.toContain(PAIR_MEMORY_ID);
        expect(yield* readableIds(FABIA_CTX)).not.toContain(PAIR_MEMORY_ID);
        expect(yield* readableIds(AUSTIN_CTX)).not.toContain(PAIR_MEMORY_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "never matches the server-side read or delete policies, even for the two people in the pair",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPairMemory;

        const policyIds = (where: ReturnType<typeof agentMemoryAccessibleBy>) =>
          db.agentMemory
            .findMany({ where: { ...AGENT_MEMORY_CURRENT_WHERE, ...where }, select: { id: true } })
            .pipe(Effect.map(ids));

        for (const ctx of [BRUNO_CTX, FABIA_CTX, AUSTIN_CTX]) {
          expect(yield* policyIds(agentMemoryAccessibleBy(ctx))).not.toContain(PAIR_MEMORY_ID);
          expect(yield* policyIds(agentMemoryDeletableBy(ctx))).not.toContain(PAIR_MEMORY_ID);
        }
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "never shows on a person hover card, even one about the other person in the pair",
    () =>
      Effect.gen(function* () {
        yield* seedPairMemory;

        const aboutFabia = yield* runZQL(
          memoryQueries.entityFacts.fn({
            args: { kind: "member", id: FABIA_MEMBER_ID },
            ctx: BRUNO_CTX,
          }),
        );
        const aboutBruno = yield* runZQL(
          memoryQueries.entityFacts.fn({
            args: { kind: "member", id: BRUNO_MEMBER_ID },
            ctx: FABIA_CTX,
          }),
        );

        expect(ids(aboutFabia)).not.toContain(PAIR_MEMORY_ID);
        expect(ids(aboutBruno)).not.toContain(PAIR_MEMORY_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "never reaches circle memory queries for a circle both people share",
    () =>
      Effect.gen(function* () {
        yield* seedPairMemory;

        const circleFacts = yield* runZQL(
          memoryQueries.entityFacts.fn({
            args: { kind: "circle", id: ALL_HANDS_TEAM_ID },
            ctx: BRUNO_CTX,
          }),
        );
        const sinceLastLook = yield* runZQL(
          memoryQueries.sinceLastLook.fn({
            args: { afterMs: 0, teamId: ALL_HANDS_TEAM_ID },
            ctx: BRUNO_CTX,
          }),
        );

        expect(ids(circleFacts)).not.toContain(PAIR_MEMORY_ID);
        expect(ids(sinceLastLook)).not.toContain(PAIR_MEMORY_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps the pair profile out of readableScopeProfile",
    () =>
      Effect.gen(function* () {
        yield* seedPairMemory;

        const profiles = yield* runZQL(
          readableScopeProfile(BRUNO_CTX)(builder.agentMemoryScopeProfile),
        );

        expect(ids(profiles)).not.toContain(PAIR_PROFILE_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves the pair memory only to the two people, through the DM panel query",
    () =>
      Effect.gen(function* () {
        yield* seedPairMemory;

        const forBruno = yield* runZQL(
          dmExtrasQueries.pairMemories.fn({ args: { personId: FABIA_MEMBER_ID }, ctx: BRUNO_CTX }),
        );
        const forFabia = yield* runZQL(
          dmExtrasQueries.pairMemories.fn({ args: { personId: BRUNO_MEMBER_ID }, ctx: FABIA_CTX }),
        );
        const forAustinWithFabia = yield* runZQL(
          dmExtrasQueries.pairMemories.fn({ args: { personId: FABIA_MEMBER_ID }, ctx: AUSTIN_CTX }),
        );
        const forAustinWithBruno = yield* runZQL(
          dmExtrasQueries.pairMemories.fn({ args: { personId: BRUNO_MEMBER_ID }, ctx: AUSTIN_CTX }),
        );

        expect(ids(forBruno)).toEqual([PAIR_MEMORY_ID]);
        expect(ids(forFabia)).toEqual([PAIR_MEMORY_ID]);
        expect(forAustinWithFabia).toEqual([]);
        expect(forAustinWithBruno).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
