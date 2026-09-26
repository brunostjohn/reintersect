import type { LinkSearchResult, MemberSearchResult, RankedResult } from "./types";
import { describe, expect, it } from "vitest";
import {
  actionResult,
  ASK_RESULT as ask,
  memberResult,
} from "$lib/components/palette/resultFixtures";
import {
  ACTION_BASE_SCORE,
  ACTION_RANK_STEP,
  actionScore,
  BOOST_MAX,
  baseScore,
  compareRanked,
  FRECENCY_CAP,
  finalScore,
  normalizeFrecency,
  tierOf,
  ZERO_BASE_SCORE,
  ZERO_PREFIX_BONUS,
} from "./score";

const member = (overrides: Partial<MemberSearchResult> = {}) =>
  memberResult("m1", { title: "Ada Lovelace", ...overrides });

const action = () => actionResult("theme", "Toggle theme", { aliases: ["dark mode"] });

const link: LinkSearchResult = {
  key: "link:resource-1",
  kind: "link",
  id: "resource-1",
  title: "Introducing runes",
  context: "Svelte",
  url: "https://svelte.dev/blog/runes",
  host: "svelte.dev",
  siteName: "Svelte",
  webPageId: "page-1",
  connectorResourceId: "resource-1",
  meiliScore: 0.42,
};

const ranked = (overrides: Partial<RankedResult>): RankedResult => ({
  result: member(),
  tier: 0,
  score: 0,
  order: 0,
  ...overrides,
});

describe("normalizeFrecency", () => {
  it("scales raw frecency against the cap", () => {
    expect(normalizeFrecency(0)).toBe(0);
    expect(normalizeFrecency(FRECENCY_CAP / 2)).toBe(0.5);
    expect(normalizeFrecency(FRECENCY_CAP)).toBe(1);
  });

  it("saturates above the cap", () => {
    expect(normalizeFrecency(FRECENCY_CAP * 4)).toBe(1);
  });
});

describe("baseScore", () => {
  it("uses the Meilisearch score when present", () => {
    expect(baseScore(member({ meiliScore: 0.92 }), "zzz")).toBe(0.92);
    expect(baseScore(member({ meiliScore: 0 }), "ada")).toBe(0);
  });

  it("gives Zero results a base score with a prefix bonus", () => {
    expect(baseScore(member(), "ada")).toBeCloseTo(ZERO_BASE_SCORE + ZERO_PREFIX_BONUS);
    expect(baseScore(member(), "ada lovelace")).toBeCloseTo(ZERO_BASE_SCORE + ZERO_PREFIX_BONUS);
    expect(baseScore(member(), "love")).toBe(ZERO_BASE_SCORE);
    expect(baseScore(member(), "")).toBe(ZERO_BASE_SCORE);
  });

  it("leaves action scoring to the match rank", () => {
    expect(baseScore(action(), "toggle theme")).toBe(ACTION_BASE_SCORE);
  });

  it("gives the ask row no base score", () => {
    expect(baseScore(ask, "anything")).toBe(0);
  });
});

describe("actionScore", () => {
  it("steps up with the match rank", () => {
    expect(actionScore(0)).toBe(ACTION_BASE_SCORE);
    expect(actionScore(6)).toBeCloseTo(ACTION_BASE_SCORE + 6 * ACTION_RANK_STEP);
    expect(actionScore(6)).toBeGreaterThan(actionScore(5));
  });

  it("keeps a frecency boost from crossing a rank step", () => {
    expect(actionScore(1) - actionScore(0)).toBeGreaterThan(BOOST_MAX);
  });
});

describe("finalScore", () => {
  it("adds a bounded frecency boost", () => {
    expect(finalScore(0.5, 0)).toBe(0.5);
    expect(finalScore(0.5, 1)).toBeCloseTo(0.5 + BOOST_MAX);
  });
});

describe("tierOf", () => {
  it("promotes the ask row only for questions", () => {
    expect(tierOf(ask, { promoteAsk: true })).toBe(-1);
    expect(tierOf(ask, { promoteAsk: false })).toBe(2);
  });

  it("places actions after entity results", () => {
    expect(tierOf(action(), { promoteAsk: true })).toBe(1);
    expect(tierOf(member(), { promoteAsk: true })).toBe(0);
  });

  it("ranks a link with the entity results on its Meilisearch score", () => {
    expect(tierOf(link, { promoteAsk: true })).toBe(0);
    expect(baseScore(link, "runes")).toBe(0.42);
  });
});

describe("compareRanked", () => {
  it("sorts by tier ascending, then score descending, then order ascending", () => {
    const entries = [
      ranked({ tier: 1, score: 0.9, order: 0 }),
      ranked({ tier: 0, score: 0.4, order: 1 }),
      ranked({ tier: 0, score: 0.8, order: 3 }),
      ranked({ tier: 0, score: 0.8, order: 2 }),
      ranked({ tier: -1, score: 0, order: 4 }),
    ];

    expect(entries.toSorted(compareRanked).map((entry) => entry.order)).toEqual([4, 2, 3, 1, 0]);
  });
});
