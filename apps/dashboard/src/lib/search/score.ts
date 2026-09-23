import type { RankedResult, ResultTier, SearchResult } from "./types";
import { MATCH_PREFIX, matchQuality } from "./textMatch";

export const BOOST_MAX = 0.15;
export const FRECENCY_CAP = 300;
export const ZERO_BASE_SCORE = 0.6;
export const ZERO_PREFIX_BONUS = 0.1;
export const ACTION_BASE_SCORE = 0.3;
export const ACTION_RANK_STEP = 0.2;
export const MAX_RESULTS = 30;

export const normalizeFrecency = (raw: number) => Math.min(1, raw / FRECENCY_CAP);

export const baseScore = (result: SearchResult, query: string) => {
  if (result.meiliScore !== undefined) return result.meiliScore;

  switch (result.kind) {
    case "askAgent":
      return 0;
    case "action":
      return ACTION_BASE_SCORE;
    default:
      return matchQuality(result.title, query) >= MATCH_PREFIX
        ? ZERO_BASE_SCORE + ZERO_PREFIX_BONUS
        : ZERO_BASE_SCORE;
  }
};

export const actionScore = (rank: number) => ACTION_BASE_SCORE + ACTION_RANK_STEP * rank;

export const finalScore = (base: number, frecencyNormalized: number) =>
  base + BOOST_MAX * frecencyNormalized;

export const tierOf = (
  result: SearchResult,
  { promoteAsk }: { promoteAsk: boolean },
): ResultTier => {
  if (result.kind === "askAgent") return promoteAsk ? -1 : 2;
  if (result.kind === "action") return 1;

  return 0;
};

export const compareRanked = (a: RankedResult, b: RankedResult) =>
  a.tier - b.tier || b.score - a.score || a.order - b.order;
