import type {
  ActionSearchResult,
  AskAgentSearchResult,
  RankedResult,
  ResultKey,
  SearchResult,
} from "./types";
import { createMatchIndex, type MatchIndex } from "./fuzzyMatch";
import { looksLikeQuestion } from "./questionGate.svelte";
import {
  actionScore,
  baseScore,
  compareRanked,
  finalScore,
  MAX_RESULTS,
  normalizeFrecency,
  tierOf,
} from "./score";

export const EMPTY_STATE_RECENT_LIMIT = 5;
export const EMPTY_STATE_ACTION_LIMIT = 3;

export interface MergeResultsOptions {
  query: string;
  zero: SearchResult[] | null;
  keyword: SearchResult[] | null;
  hybrid: SearchResult[] | null;
  stale?: SearchResult[] | null;
  actions: MatchIndex<ActionSearchResult>;
  ask: AskAgentSearchResult | null;
  frecencyOf: (key: ResultKey) => number;
  pinnedOrder: ResultKey[] | null;
}

export interface EmptyStateRowsOptions {
  recent: SearchResult[];
  topActions: ActionSearchResult[];
  ask: AskAgentSearchResult | null;
}

export const createActionIndex = (actions: readonly ActionSearchResult[]) =>
  createMatchIndex(actions, ({ path, aliases }) => ({
    title: path.at(-1) ?? "",
    path: [path.join(" "), ...path],
    aliases,
  }));

const overlayMeili = (
  entries: ReadonlyMap<ResultKey, SearchResult>,
  results: SearchResult[] | null,
): ReadonlyMap<ResultKey, SearchResult> => {
  const overlaid = (results ?? []).map((result) => {
    const existing = entries.get(result.key);

    if (!existing) return [result.key, result] as const;

    return [
      result.key,
      {
        ...existing,
        meiliScore: result.meiliScore,
        snippet: result.snippet,
        context: result.context,
        ...(result.kind === "file" && { part: result.part }),
        ...(result.kind === "story" && { lockLabel: result.lockLabel }),
      },
    ] as const;
  });

  return new Map([...entries, ...overlaid]);
};

const underlay = (
  entries: ReadonlyMap<ResultKey, SearchResult>,
  results: SearchResult[] | null | undefined,
): ReadonlyMap<ResultKey, SearchResult> =>
  new Map([
    ...entries,
    ...(results ?? [])
      .filter((result) => !entries.has(result.key))
      .map((result) => [result.key, result] as const),
  ]);

const orderRanked = (ranked: RankedResult[], pinnedOrder: ResultKey[] | null) => {
  if (!pinnedOrder) return ranked.toSorted(compareRanked);

  const byKey = new Map(ranked.map((entry) => [entry.result.key, entry]));
  const pinned = pinnedOrder.flatMap((key) => byKey.get(key) ?? []);
  const pinnedKeys = new Set(pinned.map((entry) => entry.result.key));
  const rest = ranked.filter((entry) => !pinnedKeys.has(entry.result.key)).toSorted(compareRanked);

  return [...pinned, ...rest];
};

const capResults = (ordered: RankedResult[]) => {
  const keptKeys = new Set(
    ordered
      .filter((entry) => entry.result.kind !== "askAgent")
      .slice(0, MAX_RESULTS)
      .map((entry) => entry.result.key),
  );

  return ordered.filter(
    (entry) => entry.result.kind === "askAgent" || keptKeys.has(entry.result.key),
  );
};

export const mergeResults = ({
  query,
  zero,
  keyword,
  hybrid,
  stale,
  actions,
  ask,
  frecencyOf,
  pinnedOrder,
}: MergeResultsOptions) => {
  const seeded = new Map((zero ?? []).map((result) => [result.key, result] as const));
  const merged = underlay(overlayMeili(overlayMeili(seeded, keyword), hybrid), stale);
  const matchedActions = actions.search(query);
  const promoteAsk = looksLikeQuestion(query);
  const candidates = [
    ...[...merged.values()].map((result) => ({ result, base: baseScore(result, query) })),
    ...matchedActions.map(({ item, rank }) => ({ result: item, base: actionScore(rank) })),
    ...(ask ? [{ result: ask, base: baseScore(ask, query) }] : []),
  ];

  const ranked = candidates.map(({ result, base }, order) => ({
    result,
    tier: tierOf(result, { promoteAsk }),
    score: finalScore(base, normalizeFrecency(frecencyOf(result.key))),
    order,
  }));

  return capResults(orderRanked(ranked, pinnedOrder));
};

export const emptyStateRows = ({ recent, topActions, ask }: EmptyStateRowsOptions) => {
  const rows = [
    ...recent.slice(0, EMPTY_STATE_RECENT_LIMIT),
    ...topActions.slice(0, EMPTY_STATE_ACTION_LIMIT),
    ...(ask ? [ask] : []),
  ];

  return rows.map(
    (result, order): RankedResult => ({
      result,
      tier: tierOf(result, { promoteAsk: false }),
      score: rows.length - order,
      order,
    }),
  );
};
