import type { Hit, MultiSearchQueryWithFederation } from "meilisearch";
import type { AuthContext } from "$lib/components/authGuard/types";
import type { CircleRef } from "./hitAdapters";
import type { MeiliSearchMode } from "./meiliQueries";
import type { PaletteApp, SearchCategory, SearchResult } from "./types";
import { resource } from "runed";
import { localRuntime } from "$lib/constants";
import { hitsToResults } from "./hitAdapters";
import { getMeilisearchClient } from "./meiliClient";
import {
  buildPaletteQueries,
  HYBRID_DEBOUNCE_MS,
  KEYWORD_DEBOUNCE_MS,
  PALETTE_FEDERATION_LIMIT,
} from "./meiliQueries";

export interface MeiliSearchIdentity {
  query: string;
  category: SearchCategory;
  mode: MeiliSearchMode;
  orgId: string;
}

export interface MeiliSearchRun {
  identity: MeiliSearchIdentity;
  results: SearchResult[];
}

export interface MeiliSearchRunnerOptions {
  auth: () => Pick<AuthContext, "meilisearchToken" | "orgId" | "userId" | "memberId">;
  query: () => string;
  category: () => SearchCategory;
  memoryExtras: () => boolean;
  callsEnabled: () => boolean;
  directMessagesEnabled: () => boolean;
  enabled: () => boolean;
  circles?: () => readonly CircleWithId[];
  apps?: () => readonly PaletteApp[];
}

interface CircleWithId extends CircleRef {
  id: string;
}

interface SearchHitsOptions {
  token: string;
  userId: string;
  queries: MultiSearchQueryWithFederation[];
  signal: AbortSignal;
}

// i18n-ignore: abort error message, never rendered
const abortError = () => new DOMException("The search was superseded", "AbortError");

const searchHits = ({ token, userId, queries, signal }: SearchHitsOptions) =>
  getMeilisearchClient(token)
    .multiSearch(
      { federation: { limit: PALETTE_FEDERATION_LIMIT }, queries },
      { headers: { "X-MS-USER-ID": userId }, signal },
    )
    .then(
      (response): Hit[] => {
        if (signal.aborted) throw abortError();

        return response.hits;
      },
      (error: unknown) => Promise.reject(signal.aborted ? abortError() : error),
    );

export const createMeiliSearchRunner = (options: MeiliSearchRunnerOptions) => {
  const lifetime = new AbortController();

  $effect(() => () => lifetime.abort());

  const isCurrent = (identity: MeiliSearchIdentity | null) =>
    identity !== null &&
    identity.query === options.query().trim() &&
    identity.category === options.category() &&
    identity.orgId === options.auth().orgId;

  const createModeResource = (mode: MeiliSearchMode, debounce: number) => {
    let attempted = $state<MeiliSearchIdentity | null>(null);
    const search = resource(
      [
        () => options.query().trim(),
        options.category,
        options.memoryExtras,
        options.callsEnabled,
        options.directMessagesEnabled,
        () => options.auth().meilisearchToken,
        () => options.auth().orgId,
        () => options.auth().userId,
        () => options.auth().memberId,
        () =>
          options.enabled() &&
          !(mode === "hybrid" && localRuntime) &&
          (options.query().trim().length > 0 ||
            (options.category() !== "everything" && mode === "keyword")),
        () => options.apps?.() ?? [],
      ],
      async (
        [
          query,
          category,
          memoryExtras,
          callsEnabled,
          directMessagesEnabled,
          token,
          orgId,
          userId,
          memberId,
          enabled,
          apps,
        ],
        _previous,
        { data, signal },
      ): Promise<MeiliSearchRun | undefined> => {
        if (lifetime.signal.aborted || !enabled) return data;
        if (!(token && userId && orgId)) return data;

        const identity = { query, category, mode, orgId };
        attempted = identity;
        const queries = buildPaletteQueries({
          query,
          category,
          mode,
          localRuntime,
          memoryExtras,
          callsEnabled,
          directMessagesEnabled,
          appInstallIds: apps.map(({ installId }) => installId),
        });

        if (queries.length === 0) return { identity, results: [] };

        const hits = await searchHits({ token, userId, queries, signal });

        const circles = new Map((options.circles?.() ?? []).map((circle) => [circle.id, circle]));

        return {
          identity,
          results: hitsToResults({
            hits,
            circles,
            memberId,
            apps: new Map(apps.map((app) => [app.installId, app])),
          }),
        };
      },
      { debounce },
    );

    return {
      get current() {
        return search.current?.results ?? null;
      },
      get loading() {
        return search.loading;
      },
      get error() {
        return isCurrent(attempted) ? search.error : undefined;
      },
      get identity() {
        return search.current?.identity ?? null;
      },
    };
  };

  return {
    keyword: createModeResource("keyword", KEYWORD_DEBOUNCE_MS),
    hybrid: createModeResource("hybrid", HYBRID_DEBOUNCE_MS),
    isCurrent,
  };
};
