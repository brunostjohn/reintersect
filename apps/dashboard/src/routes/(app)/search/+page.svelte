<script lang="ts">
  import type { MeiliIndexName, MeiliSearchDocument } from "@reintersect/backend/meilisearch";
  import type { SearchFilter } from "$lib/analytics";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import { Command } from "@reintersect/ui";
  import { type Hit, Meilisearch, type MultiSearchQueryWithFederation } from "meilisearch";
  import { resource } from "runed";
  import { onMount } from "svelte";
  import { crossfade, fade } from "svelte/transition";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    FilterChip,
    ResultItem,
    SearchEmpty,
    SearchResultsSkeleton,
  } from "$lib/components/search";
  import { localRuntime, MEILISEARCH_URL } from "$lib/constants";
  import { useQueryMultiToggleState, useTitle } from "$lib/hooks";
  import { searchIsPending } from "./searchProgress";

  const authContext = useAuthContext();

  let search = $state("");
  const searchCleaned = $derived(search.trim());
  let searchBox = $state<HTMLInputElement | null>(null);

  useTitle((titleStore) => {
    titleStore.title = "Search | Reintersect";
  });

  onMount(() => {
    if (searchBox) {
      searchBox.focus();
    }
  });

  const possibleFilters = ["everything", "conversations", "people", "circles"] as const;
  const ACTIVE_MEMBERS_FILTER = "deactivated = false";
  const SEARCH_RANKING_SCORE_THRESHOLD = 0.1;
  const multiToggleState = useQueryMultiToggleState("everything", possibleFilters);
  const activeFilter = $derived(
    possibleFilters.find((filter) => multiToggleState.get(filter)) ?? "everything",
  );
  type SearchPageFilter = (typeof possibleFilters)[number];

  const createPostsQuery = (searchTerm: string) =>
    ({
      indexUid: "posts",
      q: searchTerm,
      rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
      showMatchesPosition: true,
      ...(!localRuntime && {
        hybrid: {
          embedder: "posts-openai",
          semanticRatio: 0.5,
        },
      }),
    }) satisfies MultiSearchQueryWithFederation;

  const createMembersQuery = (searchTerm: string) =>
    ({
      indexUid: "members",
      q: searchTerm,
      filter: ACTIVE_MEMBERS_FILTER,
      rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
    }) satisfies MultiSearchQueryWithFederation;

  const createCirclesQuery = (searchTerm: string) =>
    ({
      indexUid: "circles",
      q: searchTerm,
      rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
    }) satisfies MultiSearchQueryWithFederation;

  const getQueriesByFilter = (searchTerm: string, filter: SearchPageFilter) => {
    if (filter === "conversations")
      return [createPostsQuery(searchTerm)] satisfies MultiSearchQueryWithFederation[];

    if (filter === "people")
      return [createMembersQuery(searchTerm)] satisfies MultiSearchQueryWithFederation[];

    if (filter === "circles")
      return [createCirclesQuery(searchTerm)] satisfies MultiSearchQueryWithFederation[];

    return [
      createMembersQuery(searchTerm),
      createCirclesQuery(searchTerm),
      createPostsQuery(searchTerm),
    ] satisfies MultiSearchQueryWithFederation[];
  };

  const searchQuery = resource(
    [
      () => searchCleaned,
      () => authContext.meilisearchToken,
      () => activeFilter,
      () => authContext.userId,
      () => authContext.orgId,
    ],
    async ([searchGot, meilisearchToken, filterForRequest, userId, orgId], _, { signal }) => {
      if (searchGot.length === 0) return null;
      if (!meilisearchToken) return null;
      if (!userId) return null;
      if (!orgId) return null;

      const meili = new Meilisearch({
        host: MEILISEARCH_URL,
        apiKey: meilisearchToken,
      });

      const results = await meili.multiSearch(
        {
          federation: { limit: 50 },
          queries: getQueriesByFilter(searchGot, filterForRequest),
        },
        {
          headers: { "X-MS-USER-ID": userId },
          signal,
        },
      );

      if (!results) throw new Error("Failed to search");

      return {
        accessScope: meilisearchToken,
        filter: filterForRequest,
        hits: results.hits,
        orgId,
        query: searchGot,
      };
    },
    {
      debounce: 80,
      lazy: true,
    },
  );

  const currentSearch = $derived.by(() => {
    const { current } = searchQuery;
    if (!current) return undefined;

    return current.accessScope === authContext.meilisearchToken &&
      current.query === searchCleaned &&
      current.filter === activeFilter &&
      current.orgId === authContext.orgId
      ? current
      : undefined;
  });
  const isSearchPending = $derived(
    searchIsPending({
      accessScope: authContext.meilisearchToken,
      current: searchQuery.current,
      enabled: Boolean(authContext.meilisearchToken && authContext.userId && authContext.orgId),
      failed: Boolean(searchQuery.error),
      filter: activeFilter,
      loading: searchQuery.loading,
      orgId: authContext.orgId,
      query: searchCleaned,
    }),
  );

  const trackedSearches = new Set<string>();
  const trackedSearchEmptyStates = new Set<string>();

  const trackSearch = (query: string, filter: SearchFilter, resultCount: number) => {
    const key = `${filter}:${query}`;
    if (trackedSearches.has(key)) return;

    trackedSearches.add(key);
    analytics.capture("search_performed", {
      filter,
      query_length: query.length,
      result_count: resultCount,
    });
  };

  $effect(() => {
    if (!currentSearch || searchQuery.loading) return;
    if (currentSearch.query.length < 2) return;

    const { filter, hits, query } = currentSearch;
    const hitsLength = hits.length;

    const timeout = window.setTimeout(() => {
      const key = `${filter}:${query}`;
      if (trackedSearches.has(key)) return;

      trackSearch(query, filter, hitsLength);

      if (hitsLength === 0 && !trackedSearchEmptyStates.has(key)) {
        trackedSearchEmptyStates.add(key);
        analytics.capture("empty_state_shown", {
          filter,
          kind: "search_results",
          query_length: query.length,
        });
      }
    }, 1000);

    return () => window.clearTimeout(timeout);
  });

  const moveToggleBy = (offset: number) => {
    const currentActiveToggle = possibleFilters.find((filter) => multiToggleState.get(filter));
    if (!currentActiveToggle) return;

    const currentIndex = possibleFilters.indexOf(currentActiveToggle);
    const newIndex = (currentIndex + offset + possibleFilters.length) % possibleFilters.length;

    multiToggleState.set(possibleFilters[newIndex], true);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey || e.altKey) && e.shiftKey && e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      moveToggleBy(-1);
    }

    if (!(e.metaKey || e.ctrlKey || e.altKey) && e.shiftKey && e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      moveToggleBy(1);
    }
  };

  const [send, receive] = crossfade({
    fallback: (e) => fade(e, { duration: 100 }),
    duration: 200,
  });
</script>

<Command.Root
  class="h-full min-h-0 w-full max-w-full overflow-hidden outline-none ring-0 ring-transparent focus-visible:ring-0"
  shouldFilter={false}
>
  <div class="flex h-full min-h-0 w-full max-w-full flex-col overflow-hidden">
    <div class="flex w-full shrink-0 items-center gap-4 border-b p-4">
      {#if isSearchPending}
        <LoaderCircle aria-hidden="true" class="size-6 animate-spin text-muted-foreground" />
      {:else}
        <Search class="size-6 text-muted-foreground" />
      {/if}
      <Command.Input renderNothing>
        {#snippet child({ props })}
          <input
            {...props}
            type="text"
            class="h-full w-full bg-transparent text-lg outline-none ring-0 ring-transparent placeholder:text-lg"
            placeholder="Search or ask a question..."
            bind:value={search}
            bind:this={searchBox}
            onkeydown={handleKeyDown}
          >
        {/snippet}
      </Command.Input>
    </div>
    <div class="flex w-full shrink-0 items-center gap-1 border-b px-4 py-2">
      <FilterChip key="everything" {multiToggleState} {send} {receive}>Everything</FilterChip>
      <FilterChip key="conversations" {multiToggleState} {send} {receive}>Conversations</FilterChip>
      <FilterChip key="people" {multiToggleState} {send} {receive}>People</FilterChip>
      <FilterChip key="circles" {multiToggleState} {send} {receive}>Circles</FilterChip>
    </div>

    <Command.List class="min-h-0 max-h-none max-w-full flex-1 overflow-y-auto px-2">
      {#if searchCleaned.length === 0}
        <SearchEmpty />
      {:else if isSearchPending}
        <SearchResultsSkeleton />
      {:else if currentSearch?.hits.length === 0}
        <Command.Empty>No results found.</Command.Empty>
      {:else if currentSearch}
        <div class="pt-2">
          {#each currentSearch.hits as hit (hit.id)}
            <ResultItem
              hit={hit as Hit<MeiliSearchDocument>}
              hitType={hit._federation!.indexUid as MeiliIndexName}
              query={searchCleaned}
            />
          {/each}
        </div>
      {/if}
    </Command.List>
  </div>
</Command.Root>
