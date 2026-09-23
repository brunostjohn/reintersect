import type { FrecencyData } from "./types";
import { isSubQuery } from "./utils";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const RECENCY_BUCKETS = [
  { maxAgeMs: 3 * HOUR_MS, points: 100 },
  { maxAgeMs: DAY_MS, points: 80 },
  { maxAgeMs: 3 * DAY_MS, points: 60 },
  { maxAgeMs: 7 * DAY_MS, points: 30 },
  { maxAgeMs: 14 * DAY_MS, points: 10 },
] as const;

export const SUB_QUERY_WEIGHT = 0.7;
export const ID_ONLY_WEIGHT = 0.5;

export interface CalculateFrecencyScoreOptions {
  data: FrecencyData;
  id: string;
  searchQuery: string | undefined;
  subQueries: string[];
  now: number;
}

export const calculateScore = (timestamps: number[], timesSelected: number, now: number) => {
  if (timestamps.length === 0) return 0;

  const totalScore = timestamps.reduce((score, timestamp) => {
    const bucket = RECENCY_BUCKETS.find(({ maxAgeMs }) => timestamp >= now - maxAgeMs);

    return score + (bucket?.points ?? 0);
  }, 0);

  return timesSelected * (totalScore / timestamps.length);
};

export const subQueriesFor = (data: FrecencyData, searchQuery: string | undefined) =>
  Object.keys(data.queries).filter((query) => isSubQuery(searchQuery, query));

export const calculateFrecencyScore = ({
  data,
  id,
  searchQuery,
  subQueries,
  now,
}: CalculateFrecencyScoreOptions) => {
  const exactSelection = searchQuery
    ? data.queries[searchQuery]?.find((selection) => selection.id === id)
    : undefined;

  if (exactSelection) {
    return calculateScore(exactSelection.selectedAt, exactSelection.timesSelected, now);
  }

  const subQuerySelection = subQueries
    .map((subQuery) => data.queries[subQuery]?.find((selection) => selection.id === id))
    .find((selection) => selection !== undefined);

  if (subQuerySelection) {
    return (
      SUB_QUERY_WEIGHT *
      calculateScore(subQuerySelection.selectedAt, subQuerySelection.timesSelected, now)
    );
  }

  const idSelection = data.selections[id];

  if (idSelection) {
    return ID_ONLY_WEIGHT * calculateScore(idSelection.selectedAt, idSelection.timesSelected, now);
  }

  return 0;
};
