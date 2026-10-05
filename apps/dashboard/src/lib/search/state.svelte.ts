import type { SearchFilter } from "$lib/analytics";
import type { AuthContext } from "$lib/components/authGuard/types";
import type { FrecencyAdapter } from "./frecency.svelte";
import type { createMeiliSearchRunner } from "./meiliSearch.svelte";
import type {
  ActionSearchResult,
  AskAgentSearchResult,
  RankedResult,
  ResultKey,
  SearchCategory,
  SearchMode,
} from "./types";
import type { ZeroInstantSource } from "./zeroInstant.svelte";
import { m } from "@reintersect/copy/messages";
import { analytics } from "$lib/analytics";
import { localRuntime } from "$lib/constants";
import { recentResultOf } from "./frecency.svelte";
import { createActionIndex, EMPTY_STATE_RECENT_LIMIT, emptyStateRows, mergeResults } from "./merge";
import { resultKey } from "./types";

export type PalettePhase = "idle" | SearchMode;

type PaletteMeiliSource = Pick<
  ReturnType<typeof createMeiliSearchRunner>,
  "keyword" | "hybrid" | "isCurrent"
>;

export interface PaletteEngineOptions {
  auth: () => Pick<AuthContext, "orgId">;
  query: () => string;
  category: () => SearchCategory;
  agentsEnabled: () => boolean;
  actions: () => ActionSearchResult[];
  frecency: Pick<FrecencyAdapter, "scoreFor" | "recentTargets">;
  zero: ZeroInstantSource;
  meili: PaletteMeiliSource;
}

interface PinnedOrder {
  query: string;
  category: SearchCategory;
  keys: ResultKey[];
}

interface PhaseOfOptions {
  query: string;
  keywordCurrent: boolean;
  hybridCurrent: boolean;
}

interface FinalModeOptions {
  phase: PalettePhase;
  hybridFailed: boolean;
  hybridDisabled: boolean;
}

export const SEARCH_DWELL_MS = 1000;
export const SEARCH_TRACK_MIN_QUERY_LENGTH = 2;

export const searchFilterOf = (category: SearchCategory): SearchFilter =>
  category === "agentChats" ? "agent_chats" : category;

export const askRow = (query: string): AskAgentSearchResult => ({
  key: resultKey("askAgent", "ask"),
  kind: "askAgent",
  id: "ask",
  title: query.trim(),
  context: m.palette_ask_agent_context(),
});

export const phaseOf = ({ query, keywordCurrent, hybridCurrent }: PhaseOfOptions): PalettePhase => {
  if (query.length === 0) return "idle";
  if (hybridCurrent) return "hybrid";
  if (keywordCurrent) return "keyword";

  return "instant";
};

export const isFinalMode = ({ phase, hybridFailed, hybridDisabled }: FinalModeOptions) =>
  phase === "hybrid" || (phase === "keyword" && (hybridDisabled || hybridFailed));

export const primaryResultCount = (ranked: readonly RankedResult[]) =>
  ranked.filter(({ tier }) => tier === 0).length;

export const createPaletteEngine = (options: PaletteEngineOptions) => {
  const { meili, zero, frecency } = options;
  const query = $derived(options.query().trim());
  const category = $derived(options.category());
  const needsSearch = $derived(query.length > 0 || category !== "everything");
  const keywordCurrent = $derived(meili.isCurrent(meili.keyword.identity));
  const hybridCurrent = $derived(meili.isCurrent(meili.hybrid.identity));
  const phase = $derived(phaseOf({ query, keywordCurrent, hybridCurrent }));
  const ask = $derived(options.agentsEnabled() ? askRow(query) : null);

  let pinned = $state<PinnedOrder | null>(null);
  const pinnedOrder = $derived(
    pinned?.query === query && pinned.category === category ? pinned.keys : null,
  );

  const staleOf = (pass: PaletteMeiliSource["keyword"]) =>
    !pass.error && pass.identity?.category === category ? (pass.current ?? []) : [];
  const settledForQuery = $derived(!needsSearch || keywordCurrent || hybridCurrent);
  const stale = $derived(
    settledForQuery ? null : [...staleOf(meili.hybrid), ...staleOf(meili.keyword)],
  );

  const actionIndex = $derived(createActionIndex(options.actions()));
  const results = $derived(
    mergeResults({
      query,
      zero: zero.results,
      keyword: keywordCurrent ? meili.keyword.current : null,
      hybrid: hybridCurrent ? meili.hybrid.current : null,
      stale,
      actions: actionIndex,
      ask,
      frecencyOf: (key) => frecency.scoreFor(key, query),
      pinnedOrder,
    }),
  );
  const emptyRows = $derived.by(() => {
    if (query.length > 0) return [];

    if (category !== "everything") {
      return (keywordCurrent ? (meili.keyword.current ?? []) : []).map(
        (result, order): RankedResult => ({ result, tier: 0, score: 0, order }),
      );
    }

    const actions = options.actions();
    const recent = frecency
      .recentTargets(EMPTY_STATE_RECENT_LIMIT)
      .flatMap((target) => recentResultOf(target, actions) ?? []);
    const recentKeys = new Set(recent.map(({ key }) => key));
    const topActions = actions.filter(({ key }) => !recentKeys.has(key));

    return emptyStateRows({ recent, topActions, ask });
  });
  const resultCount = $derived(primaryResultCount(results));
  const hybridFailed = $derived(
    Boolean(meili.hybrid.error) && !meili.hybrid.loading && !hybridCurrent,
  );
  const unavailable = $derived(
    needsSearch &&
      Boolean(meili.keyword.error) &&
      !meili.keyword.loading &&
      !keywordCurrent &&
      (query.length === 0 || localRuntime || hybridFailed),
  );
  const final = $derived(isFinalMode({ phase, hybridFailed, hybridDisabled: localRuntime }));

  const rows = $derived(query.length === 0 ? emptyRows : results);
  const loading = $derived.by(() => {
    if (!needsSearch || unavailable) return false;
    if (query.length === 0) return !keywordCurrent;

    return !final || zero.loading || meili.keyword.loading || meili.hybrid.loading;
  });

  const currentDisplay = $derived({
    orgId: options.auth().orgId,
    query,
    category,
    rows,
    unavailable,
    loading,
  });
  let previousDisplay = $state<typeof currentDisplay | null>(null);
  const readyToDisplay = $derived(!loading || primaryResultCount(rows) > 0);
  const display = $derived.by(() => {
    if (readyToDisplay || previousDisplay?.orgId !== options.auth().orgId) return currentDisplay;

    return {
      ...previousDisplay,
      rows: [
        ...previousDisplay.rows.filter(({ result }) => result.kind !== "askAgent"),
        ...rows.filter(({ result }) => result.kind === "askAgent"),
      ],
    };
  });

  $effect(() => {
    if (readyToDisplay) previousDisplay = currentDisplay;
  });

  const trackedSearches = new Set<string>();

  $effect(() => {
    const searchMode = phase;

    if (searchMode === "idle" || query.length < SEARCH_TRACK_MIN_QUERY_LENGTH) return;
    if (!final) return;

    const filter = searchFilterOf(category);
    const key = `${options.auth().orgId}:${filter}:${query}`;
    const count = resultCount;
    const queryLength = query.length;
    const timeout = window.setTimeout(() => {
      if (trackedSearches.has(key)) return;

      trackedSearches.add(key);
      analytics.capture("search_performed", {
        filter,
        query_length: queryLength,
        result_count: count,
        search_mode: searchMode,
        search_surface: "palette",
      });

      if (count > 0) return;

      analytics.capture("empty_state_shown", {
        filter,
        kind: "search_results",
        query_length: queryLength,
      });
    }, SEARCH_DWELL_MS);

    return () => window.clearTimeout(timeout);
  });

  return {
    get phase() {
      return phase;
    },
    get final() {
      return final;
    },
    get display() {
      return display;
    },
    get resultCount() {
      return resultCount;
    },
    get pinnedOrder() {
      return pinnedOrder;
    },
    get loading() {
      return loading;
    },
    markHighlightMoved: () => {
      if (pinnedOrder !== null) return;
      if (display.query !== query || display.category !== category) return;

      pinned = {
        query,
        category,
        keys: display.rows.map(({ result }) => result.key),
      };
    },
  };
};

export type PaletteEngine = ReturnType<typeof createPaletteEngine>;
