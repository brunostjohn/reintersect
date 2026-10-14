import type { MemoryScope, MemorySubject } from "#schema/index";
import type { IndexedMemoryHit } from "#search/types";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  agentMemoryAccessibleBy,
  agentMemoryAccessibleInPairs,
  agentMemoryDeletableBy,
  agentMemoryDeletableInPairs,
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Array as EffectArray, HashSet } from "effect";
import { pairMemoryScope, scopeKey } from "#schema/index";
import { hydrateMemoryHits } from "#search/hydrate";
import { findMemoryRelations } from "#search/relations";
import { forgetMemories } from "#store/forget";

const subjectOf = (memberId: string, userId: string): MemorySubject => ({
  memberId,
  orgId: REINTERSECT_ORG_ID,
  userId,
});

const BRUNO = subjectOf(BRUNO_MEMBER_ID, BRUNO_USER_ID);

const FABIA = subjectOf(FABIA_MEMBER_ID, FABIA_USER_ID);

const AUSTIN = subjectOf(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);

const pairOf = (first: string, second: string) =>
  pairMemoryScope({ organizationId: REINTERSECT_ORG_ID, memberIds: [first, second] });

const BRUNO_FABIA = pairOf(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

const BRUNO_AUSTIN = pairOf(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID);

const FABIA_AUSTIN = pairOf(FABIA_MEMBER_ID, AUSTIN_MEMBER_ID);

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const PAIR_MEMORY_ID = "pairpolicymemory0000000001";

const NOW_MILLIS = Date.UTC(2026, 9, 12, 9);

const TEST_TIMEOUT = { timeout: 60_000 };

const testLayer = () => createAllDbsLayer({ seed: true });

const seedPairMemory = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id: PAIR_MEMORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "pair",
      scopeKey: scopeKey(BRUNO_FABIA),
      pairMemberAId: BRUNO_FABIA.memberAId,
      pairMemberBId: BRUNO_FABIA.memberBId,
      kind: "knowledge",
      text: "Bruno and Fabia agreed to move the launch review to Thursday",
      contentHash: "pair-policy-memory-hash",
    },
  });
  yield* db.agentMemoryRelation.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: scopeKey(BRUNO_FABIA),
      memoryId: PAIR_MEMORY_ID,
      subjectName: "Launch review",
      subjectNormalized: "launch review",
      relation: "moved_to",
      objectName: "Thursday",
      objectNormalized: "thursday",
    },
  });
});

const PAIR_HIT: IndexedMemoryHit = {
  id: PAIR_MEMORY_ID,
  kind: "knowledge",
  scopeKind: "pair",
  scopeKey: scopeKey(BRUNO_FABIA),
  status: "current",
  text: "Indexed copy",
  createdAt: Math.floor(NOW_MILLIS / 1000),
  validUntil: 4_102_444_800,
  entities: [],
  salience: "useful",
  lastUsedAt: 0,
  useCount: 0,
  _rankingScore: 0.9,
};

const hydratedIds = (subject: MemorySubject, scopes: ReadonlyArray<MemoryScope>) =>
  hydrateMemoryHits({
    excludeKept: false,
    hits: [PAIR_HIT],
    hopOnlyIds: HashSet.empty(),
    limit: 5,
    nowMillis: NOW_MILLIS,
    queryEntities: [],
    scopes,
    subject,
  }).pipe(Effect.map(EffectArray.map(({ id }) => id)));

const relationMemoryIds = (subject: MemorySubject, scopes: ReadonlyArray<MemoryScope> = []) =>
  findMemoryRelations({ memoryIds: [PAIR_MEMORY_ID], subject, scopes }).pipe(
    Effect.map(EffectArray.map(({ memoryId }) => memoryId)),
  );

const forget = (subject: MemorySubject, scopes: ReadonlyArray<MemoryScope> = []) =>
  forgetMemories({
    memoryIds: [PAIR_MEMORY_ID, BRUNO_MEMORY_ID],
    reason: "Asked to forget it.",
    subject,
    surface: "dm_agent",
    scopes,
  });

describe("the pair memory policy arms", () => {
  it("leave the read and delete policies exactly as they were when no pair is asked for", () => {
    expect(agentMemoryAccessibleInPairs(BRUNO, [])).toStrictEqual(agentMemoryAccessibleBy(BRUNO));
    expect(agentMemoryDeletableInPairs(BRUNO, [])).toStrictEqual(agentMemoryDeletableBy(BRUNO));
  });

  it("add nothing for a pair the person is not one of", () => {
    expect(agentMemoryAccessibleInPairs(AUSTIN, [BRUNO_FABIA])).toStrictEqual(
      agentMemoryAccessibleBy(AUSTIN),
    );
    expect(agentMemoryDeletableInPairs(AUSTIN, [BRUNO_FABIA])).toStrictEqual(
      agentMemoryDeletableBy(AUSTIN),
    );
  });
});

describe("pair facts in retrieval", () => {
  it.effect(
    "come back only when the retrieval asks for that pair and the asker is one of the two",
    () =>
      Effect.gen(function* () {
        yield* seedPairMemory;

        expect(yield* hydratedIds(BRUNO, [WORKSPACE_SCOPE, BRUNO_FABIA])).toStrictEqual([
          PAIR_MEMORY_ID,
        ]);
        expect(yield* hydratedIds(FABIA, [BRUNO_FABIA])).toStrictEqual([PAIR_MEMORY_ID]);
        expect(yield* hydratedIds(BRUNO, [WORKSPACE_SCOPE])).toStrictEqual([]);
        expect(yield* hydratedIds(BRUNO, [])).toStrictEqual([]);
        expect(yield* hydratedIds(BRUNO, [BRUNO_AUSTIN])).toStrictEqual([]);
        expect(yield* hydratedIds(AUSTIN, [BRUNO_FABIA])).toStrictEqual([]);
        expect(yield* hydratedIds(AUSTIN, [BRUNO_AUSTIN])).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "bring their relations along under the same rule",
    () =>
      Effect.gen(function* () {
        yield* seedPairMemory;

        expect(yield* relationMemoryIds(BRUNO, [BRUNO_FABIA])).toStrictEqual([PAIR_MEMORY_ID]);
        expect(yield* relationMemoryIds(FABIA, [BRUNO_FABIA])).toStrictEqual([PAIR_MEMORY_ID]);
        expect(yield* relationMemoryIds(BRUNO)).toStrictEqual([]);
        expect(yield* relationMemoryIds(BRUNO, [WORKSPACE_SCOPE])).toStrictEqual([]);
        expect(yield* relationMemoryIds(AUSTIN, [BRUNO_FABIA])).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );
});

describe("forgetting a pair fact", () => {
  it.effect(
    "needs the pair's scope and one of the two people, and unlocks nothing else",
    () =>
      Effect.gen(function* () {
        yield* seedPairMemory;

        expect(yield* forget(FABIA)).toStrictEqual([]);
        expect(yield* forget(AUSTIN, [BRUNO_FABIA])).toStrictEqual([]);
        expect(yield* forget(FABIA, [FABIA_AUSTIN])).toStrictEqual([]);
        expect(yield* forget(FABIA, [BRUNO_FABIA])).toStrictEqual([PAIR_MEMORY_ID]);
        expect(yield* hydratedIds(BRUNO, [BRUNO_FABIA])).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );
});
