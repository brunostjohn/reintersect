import type { MemoryScope } from "#schema/index";
import type { IndexedMemoryHit, MemoryDedupFact } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  FORGOTTEN_MEMORY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SUPERSEDED_MEMORY_ID,
  SUPERSEDING_MEMORY_ID,
} from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { memoryContentHash } from "#store/contentHash";
import { MEMORY_NEAR_DUPLICATE_QUERY_LIMIT } from "./constants";
import { findMemoryDedupCandidates, findNearDuplicates, findSubjectRoleFacts } from "./dedup";

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const EXISTING_PERSONAL_TEXT = "Bruno wants short answers with the code first.";
const FORGOTTEN_TEXT = "Bruno is moving flat this month.";
const CREATED_AT_EPOCH_SECONDS = Math.floor(Date.UTC(2026, 1, 1, 9) / 1000);

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

const fact = (text: string): MemoryDedupFact => ({ kind: "preference", scope: MEMBER_SCOPE, text });

const indexedHit = (id: string, score: number): IndexedMemoryHit => ({
  id,
  kind: "preference",
  scopeKind: "member",
  scopeKey: `member:${BRUNO_MEMBER_ID}`,
  status: "current",
  text: "Indexed copy that hydration must replace",
  createdAt: CREATED_AT_EPOCH_SECONDS,
  validUntil: 4_102_444_800,
  entities: [],
  salience: "useful",
  lastUsedAt: 0,
  useCount: 0,
  _rankingScore: score,
});

const alignSeededHashes = Effect.flatMap(PrismaService, (db) =>
  Effect.all([
    db.agentMemory.update({
      where: { id: BRUNO_MEMORY_ID },
      data: { contentHash: memoryContentHash(EXISTING_PERSONAL_TEXT) },
    }),
    db.agentMemory.update({
      where: { id: FORGOTTEN_MEMORY_ID },
      data: { contentHash: memoryContentHash(FORGOTTEN_TEXT) },
    }),
  ]),
);

const findCandidates = (facts: ReadonlyArray<MemoryDedupFact>) =>
  findMemoryDedupCandidates({
    facts,
    keywordOnly: true,
    organizationId: REINTERSECT_ORG_ID,
  });

describe("findMemoryDedupCandidates", () => {
  it.effect(
    "answers an exact repeat from Postgres without searching",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* alignSeededHashes;

        const groups = yield* findCandidates([fact(EXISTING_PERSONAL_TEXT)]);

        expect(groups).toHaveLength(1);
        expect(groups[0]?.candidates.map(({ id }) => id)).toStrictEqual([BRUNO_MEMORY_ID]);
        expect(groups[0]?.candidates[0]?.status).toBe("current");
        expect(groups[0]?.candidates[0]?.text).toBe(EXISTING_PERSONAL_TEXT);
        expect(yield* meilisearch.getSearchRequests).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "sees a fact that was forgotten so it is never written again",
    () =>
      Effect.gen(function* () {
        yield* alignSeededHashes;

        const groups = yield* findCandidates([fact(FORGOTTEN_TEXT)]);

        expect(groups[0]?.candidates).toHaveLength(1);
        expect(groups[0]?.candidates[0]?.id).toBe(FORGOTTEN_MEMORY_ID);
        expect(groups[0]?.candidates[0]?.status).toBe("forgotten");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "searches the scope for near duplicates and keeps superseded rows visible",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([
          [indexedHit(SUPERSEDED_MEMORY_ID, 0.7), indexedHit(BRUNO_MEMORY_ID, 0.3)],
        ]);

        const groups = yield* findCandidates([fact("Bruno leads something new")]);

        expect(groups).toHaveLength(1);
        expect(groups[0]?.candidates.map(({ id }) => id)).toStrictEqual([
          SUPERSEDED_MEMORY_ID,
          BRUNO_MEMORY_ID,
        ]);
        expect(groups[0]?.candidates[0]?.status).toBe("superseded");
        expect(groups[0]?.candidates[0]?.text).toBe("Bruno leads the mobile app work.");
        expect(groups[0]?.candidates[0]?.score).toBeCloseTo(0.7, 10);

        const requests = yield* meilisearch.getSearchRequests;

        expect(requests).toHaveLength(1);
        expect(String(requests[0]?.filter)).not.toContain("status");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps one group per fact and only searches the ones without an exact match",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* alignSeededHashes;
        yield* meilisearch.setSearchResponses([[indexedHit(SUPERSEDED_MEMORY_ID, 0.6)]]);

        const groups = yield* findCandidates([
          fact(EXISTING_PERSONAL_TEXT),
          fact("Bruno leads something new"),
        ]);

        expect(groups.map(({ factIndex }) => factIndex)).toStrictEqual([0, 1]);
        expect(groups[0]?.candidates.map(({ id }) => id)).toStrictEqual([BRUNO_MEMORY_ID]);
        expect(groups[1]?.candidates.map(({ id }) => id)).toStrictEqual([SUPERSEDED_MEMORY_ID]);
        expect(yield* meilisearch.getSearchRequests).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const SHIPS_WITH_DATE = "Bruno St John ships the notifications rewrite on 30 November 2026";
const SHIPS_WITHOUT_DATE = "Bruno St John ships the notifications rewrite";

const nearHit = (id: string, text: string, status = "current") => ({
  id,
  kind: "personal",
  scopeKind: "member",
  scopeKey: `member:${BRUNO_MEMBER_ID}`,
  status,
  text,
  createdAt: CREATED_AT_EPOCH_SECONDS,
  validUntil: 4_102_444_800,
});

const findNear = (facts: ReadonlyArray<MemoryDedupFact>) =>
  findNearDuplicates({ facts, organizationId: REINTERSECT_ORG_ID });

const outcomeFor = (text: string, hits: ReadonlyArray<ReturnType<typeof nearHit>>) =>
  Effect.gen(function* () {
    const meilisearch = yield* MeilisearchTest;

    yield* meilisearch.setSearchResponses([hits]);

    const results = yield* findNear([fact(text)]);

    return results[0]?.outcome;
  }).pipe(Effect.provide(MeilisearchTestLayer));

describe("findNearDuplicates", () => {
  it.effect("leaves a fact alone when nothing it found is worded like it", () =>
    Effect.gen(function* () {
      const outcome = yield* outcomeFor("alpha beta gamma delta", [
        nearHit(BRUNO_MEMORY_ID, "alpha beta gamma epsilon zeta"),
      ]);

      expect(outcome).toStrictEqual({ kind: "none" });
    }),
  );

  it.effect("treats the threshold itself as a near duplicate", () =>
    Effect.gen(function* () {
      const outcome = yield* outcomeFor("alpha beta gamma delta", [
        nearHit(BRUNO_MEMORY_ID, "alpha beta gamma epsilon"),
      ]);

      expect(outcome).toStrictEqual({ kind: "skip", existingId: BRUNO_MEMORY_ID });
    }),
  );

  it.effect("skips a rewording and picks the closest candidate it was given", () =>
    Effect.gen(function* () {
      const outcome = yield* outcomeFor("Bruno St John prefers short answers with code first", [
        nearHit(SUPERSEDED_MEMORY_ID, "Devin Park owns the billing service"),
        nearHit(BRUNO_MEMORY_ID, "Bruno St John prefers short answers with the code first"),
      ]);

      expect(outcome).toStrictEqual({ kind: "skip", existingId: BRUNO_MEMORY_ID });
    }),
  );

  it.effect("supersedes the vaguer wording when the new fact carries more", () =>
    Effect.gen(function* () {
      const outcome = yield* outcomeFor(SHIPS_WITH_DATE, [
        nearHit(BRUNO_MEMORY_ID, SHIPS_WITHOUT_DATE),
      ]);

      expect(outcome).toStrictEqual({ kind: "supersede", existingId: BRUNO_MEMORY_ID });
    }),
  );

  it.effect("keeps the dated fact by skipping the vaguer repeat of it", () =>
    Effect.gen(function* () {
      const outcome = yield* outcomeFor(SHIPS_WITHOUT_DATE, [
        nearHit(BRUNO_MEMORY_ID, SHIPS_WITH_DATE),
      ]);

      expect(outcome).toStrictEqual({ kind: "skip", existingId: BRUNO_MEMORY_ID });
    }),
  );

  it.effect("drops a rewording of a fact the person asked to forget", () =>
    Effect.gen(function* () {
      const outcome = yield* outcomeFor("Bruno St John is moving flat this month", [
        nearHit(FORGOTTEN_MEMORY_ID, FORGOTTEN_TEXT, "forgotten"),
      ]);

      expect(outcome).toStrictEqual({ kind: "forgotten", existingId: FORGOTTEN_MEMORY_ID });
    }),
  );

  it.effect("lets a forgotten match win over a closer live one", () =>
    Effect.gen(function* () {
      const outcome = yield* outcomeFor(SHIPS_WITH_DATE, [
        nearHit(BRUNO_MEMORY_ID, SHIPS_WITH_DATE),
        nearHit(FORGOTTEN_MEMORY_ID, SHIPS_WITHOUT_DATE, "forgotten"),
      ]);

      expect(outcome).toStrictEqual({ kind: "forgotten", existingId: FORGOTTEN_MEMORY_ID });
    }),
  );

  it.effect("caps the batch and passes the rest of the facts through untouched", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      const facts = Array.from({ length: MEMORY_NEAR_DUPLICATE_QUERY_LIMIT + 5 }, (_, index) =>
        fact(`Fact number ${index}`),
      );
      const results = yield* findNear(facts);

      expect(yield* meilisearch.getSearchRequests).toHaveLength(MEMORY_NEAR_DUPLICATE_QUERY_LIMIT);
      expect(results).toHaveLength(facts.length);
      expect(results.map(({ factIndex }) => factIndex)).toStrictEqual(
        facts.map((_, index) => index),
      );
      expect(results.every(({ outcome }) => outcome.kind === "none")).toBe(true);
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );
});

describe("findSubjectRoleFacts", () => {
  it.effect(
    "reads the current role facts a person's own member scope holds about them",
    () =>
      Effect.gen(function* () {
        const facts = yield* findSubjectRoleFacts({
          limit: 12,
          memberIds: [BRUNO_MEMBER_ID],
          organizationId: REINTERSECT_ORG_ID,
        });

        expect(facts.map(({ id }) => id)).toStrictEqual([SUPERSEDING_MEMORY_ID]);
        expect(facts[0]?.kind).toBe("profile");
        expect(facts[0]?.scope).toStrictEqual(MEMBER_SCOPE);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads nothing when no member is named",
    () =>
      Effect.gen(function* () {
        const facts = yield* findSubjectRoleFacts({
          limit: 12,
          memberIds: [],
          organizationId: REINTERSECT_ORG_ID,
        });

        expect(facts).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
