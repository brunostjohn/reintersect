import type { MemoryKind } from "#schema/index";
import type { IndexedMemoryHit } from "./types";
import { describe, expect, it } from "vitest";
import {
  MEMORY_DECAY_CEILING,
  MEMORY_DECAY_FLOOR,
  MEMORY_ENTITY_BOOST_WEIGHT,
  MEMORY_SALIENCE_BOOST,
  MEMORY_USE_BONUS_MAX_USES,
  MEMORY_USE_BONUS_PER_USE,
} from "./constants";
import { memoryDecayWeight, mergeMemoryHits, rerankMemoryHits } from "./ranking";

const DAY_MILLIS = 86_400_000;
const NOW_MILLIS = Date.UTC(2026, 8, 14, 12);
const NOW_SECONDS = NOW_MILLIS / 1000;

const hit = (id: string, overrides: Partial<IndexedMemoryHit>): IndexedMemoryHit => ({
  id,
  kind: "knowledge",
  scopeKind: "workspace",
  scopeKey: "workspace:org_2h9k",
  status: "current",
  text: `Fact ${id}`,
  createdAt: NOW_SECONDS,
  validUntil: 4_102_444_800,
  entities: [],
  salience: "useful",
  lastUsedAt: 0,
  useCount: 0,
  ...overrides,
});

interface DecayCase {
  readonly ageDays?: number;
  readonly kind?: MemoryKind;
  readonly useCount?: number;
}

const decay = ({ ageDays = 0, kind = "work_state", useCount = 0 }: DecayCase) =>
  memoryDecayWeight({
    kind,
    lastUsedMillis: NOW_MILLIS - ageDays * DAY_MILLIS,
    nowMillis: NOW_MILLIS,
    useCount,
  });

describe("memoryDecayWeight", () => {
  it("scores a fact used right now at the ceiling", () => {
    expect(decay({})).toBeCloseTo(MEMORY_DECAY_CEILING, 10);
  });

  it("approaches the floor as the last use recedes and never rises with age", () => {
    const weights = [0, 1, 7, 30, 365, 3650].map((ageDays) => decay({ ageDays }));

    for (const weight of weights) {
      expect(weight).toBeGreaterThanOrEqual(MEMORY_DECAY_FLOOR);
      expect(weight).toBeLessThanOrEqual(MEMORY_DECAY_CEILING);
    }

    expect(weights).toStrictEqual([...weights].sort((left, right) => right - left));
    expect(decay({ ageDays: 3650 })).toBeCloseTo(MEMORY_DECAY_FLOOR, 4);
  });

  it("clamps a use stamped in the future to the ceiling", () => {
    expect(decay({ ageDays: -30 })).toBeCloseTo(MEMORY_DECAY_CEILING, 10);
  });

  it("halves the decayable part at the kind's half-life", () => {
    expect(decay({ ageDays: 14 })).toBeCloseTo(
      MEMORY_DECAY_FLOOR + (MEMORY_DECAY_CEILING - MEMORY_DECAY_FLOOR) / 2,
      10,
    );
  });

  it("decays working state faster than a decision of the same age", () => {
    expect(decay({ ageDays: 90 })).toBeLessThan(decay({ ageDays: 90, kind: "decision" }));
  });

  it("adds the use bonus per use and stops at the cap", () => {
    expect(decay({ useCount: 3 })).toBeCloseTo(
      MEMORY_DECAY_CEILING + 3 * MEMORY_USE_BONUS_PER_USE,
      10,
    );
    expect(decay({ useCount: MEMORY_USE_BONUS_MAX_USES + 40 })).toBeCloseTo(
      MEMORY_DECAY_CEILING + MEMORY_USE_BONUS_MAX_USES * MEMORY_USE_BONUS_PER_USE,
      10,
    );
  });

  it("stays inside the documented range", () => {
    expect(decay({ ageDays: 3650, useCount: 0 })).toBeGreaterThanOrEqual(MEMORY_DECAY_FLOOR);
    expect(decay({ ageDays: 0, useCount: 100 })).toBeCloseTo(
      MEMORY_DECAY_CEILING + MEMORY_USE_BONUS_MAX_USES * MEMORY_USE_BONUS_PER_USE,
      10,
    );
  });
});

describe("mergeMemoryHits", () => {
  it("keeps one entry per id at the highest search score", () => {
    const merged = mergeMemoryHits([
      [hit("a", { _rankingScore: 0.4 }), hit("b", { _rankingScore: 0.9 })],
      [hit("a", { _rankingScore: 0.7 })],
    ]);

    expect(merged.map(({ id }) => id)).toStrictEqual(["a", "b"]);
    expect(merged[0]?._rankingScore).toBe(0.7);
  });

  it("prefers the richer copy of a duplicate", () => {
    const merged = mergeMemoryHits([
      [hit("a", { _rankingScore: 0.8 })],
      [hit("a", { _rankingScore: 0.2, entities: ["meilisearch"] })],
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.entities).toStrictEqual(["meilisearch"]);
    expect(merged[0]?._rankingScore).toBe(0.8);
  });

  it("carries a score through when only one copy was scored", () => {
    const merged = mergeMemoryHits([[hit("a", {})], [hit("a", { _rankingScore: 0.3 })]]);

    expect(merged[0]?._rankingScore).toBe(0.3);
  });

  it("returns nothing for empty lists", () => {
    expect(mergeMemoryHits([])).toStrictEqual([]);
    expect(mergeMemoryHits([[], []])).toStrictEqual([]);
  });
});

describe("rerankMemoryHits", () => {
  it("orders by the search score weighted by decay", () => {
    const ranked = rerankMemoryHits({
      hits: [
        hit("stale", { _rankingScore: 0.9, createdAt: NOW_SECONDS - 400 * 86_400 }),
        hit("fresh", { _rankingScore: 0.8 }),
      ],
      nowMillis: NOW_MILLIS,
      queryEntities: [],
    });

    expect(ranked.map(({ hit: entry }) => entry.id)).toStrictEqual(["fresh", "stale"]);
  });

  it("falls back to the creation date when a fact has never been used", () => {
    const [ranked] = rerankMemoryHits({
      hits: [hit("never", { _rankingScore: 1, createdAt: NOW_SECONDS - 14 * 86_400 })],
      nowMillis: NOW_MILLIS,
      queryEntities: [],
    });

    expect(ranked?.score).toBeCloseTo(
      (1 / (1 + MEMORY_SALIENCE_BOOST)) *
        (MEMORY_DECAY_FLOOR + (MEMORY_DECAY_CEILING - MEMORY_DECAY_FLOOR) * 0.5 ** (14 / 365)),
      10,
    );
  });

  it("prefers the last use over the creation date", () => {
    const ranked = rerankMemoryHits({
      hits: [
        hit("old-but-used", {
          _rankingScore: 0.6,
          createdAt: NOW_SECONDS - 700 * 86_400,
          lastUsedAt: NOW_SECONDS,
        }),
        hit("new-and-idle", { _rankingScore: 0.6, createdAt: NOW_SECONDS - 300 * 86_400 }),
      ],
      nowMillis: NOW_MILLIS,
      queryEntities: [],
    });

    expect(ranked.map(({ hit: entry }) => entry.id)).toStrictEqual([
      "old-but-used",
      "new-and-idle",
    ]);
  });

  it("boosts a hit in proportion to the query entities it shares", () => {
    const ranked = rerankMemoryHits({
      hits: [
        hit("both", { _rankingScore: 0.5, entities: ["meilisearch", "devin park"] }),
        hit("one", { _rankingScore: 0.5, entities: ["meilisearch", "zero"] }),
        hit("none", { _rankingScore: 0.5, entities: ["zero"] }),
      ],
      nowMillis: NOW_MILLIS,
      queryEntities: ["meilisearch", "devin park"],
    });

    expect(ranked.map(({ hit: entry }) => entry.id)).toStrictEqual(["both", "one", "none"]);

    const maxPossible = 1 + MEMORY_ENTITY_BOOST_WEIGHT + MEMORY_SALIENCE_BOOST;

    expect(ranked[0]?.score).toBeCloseTo(
      ((0.5 + MEMORY_ENTITY_BOOST_WEIGHT) / maxPossible) * MEMORY_DECAY_CEILING,
      10,
    );
    expect(ranked[1]?.score).toBeCloseTo(
      ((0.5 + MEMORY_ENTITY_BOOST_WEIGHT / 2) / maxPossible) * MEMORY_DECAY_CEILING,
      10,
    );
  });

  it("leaves the entity headroom out when the query named nothing", () => {
    const [ranked] = rerankMemoryHits({
      hits: [hit("plain", { _rankingScore: 0.5, entities: ["meilisearch"] })],
      nowMillis: NOW_MILLIS,
      queryEntities: [],
    });

    expect(ranked?.score).toBeCloseTo(
      (0.5 / (1 + MEMORY_SALIENCE_BOOST)) * MEMORY_DECAY_CEILING,
      10,
    );
  });

  it("puts a core fact in front of a detail with the same score", () => {
    const ranked = rerankMemoryHits({
      hits: [
        hit("detail", { _rankingScore: 0.5, salience: "detail" }),
        hit("core", { _rankingScore: 0.5, salience: "core" }),
      ],
      nowMillis: NOW_MILLIS,
      queryEntities: [],
    });

    expect(ranked.map(({ hit: entry }) => entry.id)).toStrictEqual(["core", "detail"]);
  });

  it("breaks a tied score on salience before the search order", () => {
    const ranked = rerankMemoryHits({
      hits: [
        hit("detail", { _rankingScore: 0.5, salience: "detail" }),
        hit("useful", { _rankingScore: 0.5, salience: "useful" }),
      ],
      nowMillis: NOW_MILLIS,
      queryEntities: [],
    });

    expect(ranked.map(({ hit: entry }) => entry.id)).toStrictEqual(["useful", "detail"]);
  });

  it("keeps the search order when the weighted scores and salience tie", () => {
    const ranked = rerankMemoryHits({
      hits: [hit("first", { _rankingScore: 0.5 }), hit("second", { _rankingScore: 0.5 })],
      nowMillis: NOW_MILLIS,
      queryEntities: [],
    });

    expect(ranked.map(({ hit: entry }) => entry.id)).toStrictEqual(["first", "second"]);
  });

  it("counts a use bonus toward the order", () => {
    const ranked = rerankMemoryHits({
      hits: [
        hit("unused", { _rankingScore: 0.5, useCount: 0 }),
        hit("used", { _rankingScore: 0.5, useCount: MEMORY_USE_BONUS_MAX_USES }),
      ],
      nowMillis: NOW_MILLIS,
      queryEntities: [],
    });

    expect(ranked.map(({ hit: entry }) => entry.id)).toStrictEqual(["used", "unused"]);
  });
});
