import type { GithubSearchFilter } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { GithubSearchQuery } from "@reintersect/effect/schema/externalReferences";
import { createQuery, skipToken } from "@tanstack/svelte-query";
import { Schema } from "effect";
import { Debounced } from "runed";
import {
  REFERENCE_DENIED_TAGS,
  useReferenceCooldown,
} from "#svelte/nodes/externalReference/useReferenceCooldown.svelte.ts";
import {
  EMPTY_GITHUB_SEARCH_RESULTS,
  githubSearchRows,
  rankGithubSearchResults,
} from "./githubSearchRows";
import { githubReferenceId, rankByFrecency } from "./referenceFrecency";
import { githubSearchRequest } from "./searchQueries";

const GITHUB_SEARCH_MIN_LENGTH = 2;

const searchable = (term: string) =>
  term.length >= GITHUB_SEARCH_MIN_LENGTH && Schema.is(GithubSearchQuery)(term);

interface UseGithubSearchOptions {
  adapter: () => ExternalReferenceAdapter;
  query: () => string;
}

export const useGithubSearch = (options: UseGithubSearchOptions) => {
  const typed = $derived(options.query().trim());
  const debounced = new Debounced(() => typed, 200);
  const request = $derived(githubSearchRequest(typed));
  const asked = $derived(githubSearchRequest(debounced.current));
  const validQuery = $derived(searchable(request.term));
  let picked = $state<{ word: GithubSearchFilter; value: GithubSearchFilter }>();
  const filter = $derived(picked?.word === asked.filter ? picked.value : asked.filter);
  const query = createQuery(() => ({
    ...(options.adapter().searchGithubQueryOptions?.(asked.term, filter) ?? {
      queryKey: ["github-search-unavailable"],
      queryFn: skipToken,
    }),
    enabled: searchable(asked.term),
  }));
  const errorTag = $derived(query.error && "_tag" in query.error ? query.error._tag : undefined);
  const cooldown = useReferenceCooldown(() => query.error);
  const disconnected = $derived(errorTag === "ExternalReferenceDisconnected");
  const denied = $derived(disconnected || REFERENCE_DENIED_TAGS.has(errorTag));
  const mismatchedQuery = $derived(typed !== debounced.current);
  const results = $derived(
    !validQuery || mismatchedQuery || denied
      ? EMPTY_GITHUB_SEARCH_RESULTS
      : (query.data ?? EMPTY_GITHUB_SEARCH_RESULTS),
  );
  const rows = $derived(
    rankByFrecency({
      provider: "github",
      scope: options.adapter().scopeKey("github"),
      term: request.term,
      items:
        filter === "all"
          ? rankGithubSearchResults(request.term, results)
          : githubSearchRows(results, filter),
      idOf: githubReferenceId,
    }),
  );
  const failure = $derived(query.isError && rows.length === 0 && !mismatchedQuery);

  return {
    query,
    cooldown,
    selectFilter: (value: GithubSearchFilter) => {
      picked = { word: asked.filter, value };
    },
    get current() {
      const recoveryHref = options.adapter().settingsHref("github");

      return {
        filter,
        term: request.term,
        validQuery,
        errorTag,
        disconnected,
        denied,
        mismatchedQuery,
        rows,
        failure,
        recoveryHref,
        codeUnavailable: results.code.unavailable,
        truncated: results.truncated,
        waiting: mismatchedQuery || (query.isPending && !query.data),
        hasRecovery: failure && disconnected && recoveryHref !== undefined,
        refreshError: query.isRefetchError && rows.length > 0,
      };
    },
    retry: () => {
      if (!(cooldown.active || query.isFetching)) void query.refetch();
    },
  };
};
