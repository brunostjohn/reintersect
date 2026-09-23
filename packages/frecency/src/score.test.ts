import type { FrecencyData } from "./types";
import { describe, expect, it } from "vitest";
import {
  calculateFrecencyScore,
  calculateScore,
  ID_ONLY_WEIGHT,
  SUB_QUERY_WEIGHT,
  subQueriesFor,
} from "./score";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const NOW = Date.UTC(2026, 8, 23, 12);

const emptyData = (): FrecencyData => ({ queries: {}, selections: {}, recentSelections: [] });

describe("calculateScore", () => {
  it("returns 0 without timestamps", () => {
    expect(calculateScore([], 5, NOW)).toBe(0);
  });

  it.each([
    [0, 100],
    [3 * HOUR_MS, 100],
    [3 * HOUR_MS + 1, 80],
    [DAY_MS, 80],
    [DAY_MS + 1, 60],
    [3 * DAY_MS, 60],
    [3 * DAY_MS + 1, 30],
    [7 * DAY_MS, 30],
    [7 * DAY_MS + 1, 10],
    [14 * DAY_MS, 10],
    [14 * DAY_MS + 1, 0],
  ])("scores a selection %d ms old as %d points", (age, points) => {
    expect(calculateScore([NOW - age], 1, NOW)).toBe(points);
  });

  it("averages bucket points and multiplies by times selected", () => {
    expect(calculateScore([NOW, NOW - 2 * DAY_MS], 3, NOW)).toBe(3 * ((100 + 60) / 2));
  });

  it("treats future timestamps as the most recent bucket", () => {
    expect(calculateScore([NOW + HOUR_MS], 1, NOW)).toBe(100);
  });
});

describe("subQueriesFor", () => {
  it("returns saved queries that the search query prefixes by word", () => {
    const data: FrecencyData = {
      ...emptyData(),
      queries: { "design team": [], "team design": [], marketing: [] },
    };

    expect(subQueriesFor(data, "de tea")).toEqual(["design team", "team design"]);
    expect(subQueriesFor(data, "mar")).toEqual(["marketing"]);
  });

  it("returns nothing for an empty query", () => {
    const data: FrecencyData = { ...emptyData(), queries: { design: [] } };

    expect(subQueriesFor(data, undefined)).toEqual([]);
    expect(subQueriesFor(data, "")).toEqual([]);
  });
});

describe("calculateFrecencyScore", () => {
  const data: FrecencyData = {
    queries: {
      ada: [{ id: "ada", timesSelected: 2, selectedAt: [NOW, NOW] }],
      "ada lovelace": [{ id: "lovelace", timesSelected: 1, selectedAt: [NOW] }],
    },
    selections: {
      ada: { timesSelected: 4, selectedAt: [NOW], queries: { ada: true } },
      grace: { timesSelected: 1, selectedAt: [NOW - 2 * DAY_MS], queries: {} },
    },
    recentSelections: ["ada", "grace"],
  };

  const score = (id: string, searchQuery: string | undefined) =>
    calculateFrecencyScore({
      data,
      id,
      searchQuery,
      subQueries: subQueriesFor(data, searchQuery),
      now: NOW,
    });

  it("scores an exact query selection at full weight", () => {
    expect(score("ada", "ada")).toBe(200);
  });

  it("scores a sub-query selection at the sub-query weight", () => {
    expect(score("lovelace", "ada love")).toBe(SUB_QUERY_WEIGHT * 100);
  });

  it("prefers the first sub-query that holds the id", () => {
    expect(score("ada", "a")).toBe(SUB_QUERY_WEIGHT * 200);
  });

  it("falls back to id-only selections at the id weight", () => {
    expect(score("ada", "zzz")).toBe(ID_ONLY_WEIGHT * 400);
    expect(score("grace", undefined)).toBe(ID_ONLY_WEIGHT * 60);
  });

  it("returns 0 for unknown ids", () => {
    expect(score("nobody", "ada")).toBe(0);
  });
});
