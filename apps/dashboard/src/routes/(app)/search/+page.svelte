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
  import { VList } from "virtua/svelte";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { FilterChip, ResultItem, SearchEmpty } from "$lib/components/search";
  import { localRuntime, MEILISEARCH_URL } from "$lib/constants";
  import { useQueryMultiToggleState, useTitle } from "$lib/hooks";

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
  const multiToggleState = useQueryMultiToggleState("everything", possibleFilters);
  const activeFilter = $derived(
    possibleFilters.find((filter) => multiToggleState.get(filter)) ?? "everything",
  );
  type SearchPageFilter = (typeof possibleFilters)[number];

  const createPostsQuery = (searchTerm: string) =>
    ({
      indexUid: "posts",
      q: searchTerm,
      showMatchesPosition: true,
      ...(!localRuntime && {
        hybrid: {
          embedder: "posts-openai",
        },
      }),
    }) satisfies MultiSearchQueryWithFederation;

  const getQueriesByFilter = (searchTerm: string, filter: SearchPageFilter) => {
    if (filter === "conversations")
      return [createPostsQuery(searchTerm)] satisfies MultiSearchQueryWithFederation[];

    if (filter === "people")
      return [
        {
          indexUid: "members",
          q: searchTerm,
          filter: ACTIVE_MEMBERS_FILTER,
        },
      ] satisfies MultiSearchQueryWithFederation[];

    if (filter === "circles")
      return [
        {
          indexUid: "circles",
          q: searchTerm,
        },
      ] satisfies MultiSearchQueryWithFederation[];

    return [
      {
        indexUid: "members",
        q: searchTerm,
        filter: ACTIVE_MEMBERS_FILTER,
      },
      {
        indexUid: "circles",
        q: searchTerm,
      },
      createPostsQuery(searchTerm),
    ] satisfies MultiSearchQueryWithFederation[];
  };

  const searchQuery = resource(
    [() => searchCleaned, () => authContext.meilisearchToken, () => activeFilter],
    async ([searchGot, meilisearchToken, filterForRequest], _, { signal }) => {
      if (searchGot.length === 0) return null;
      if (!meilisearchToken) return null;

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
          signal,
        },
      );

      if (!results) throw new Error("Failed to search");

      return {
        filter: filterForRequest,
        hits: results.hits,
        query: searchGot,
      };
    },
    {
      debounce: 80,
      lazy: true,
    },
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
    const completedSearch = searchQuery.current;

    if (!completedSearch || searchQuery.loading) return;
    if (completedSearch.query !== searchCleaned || completedSearch.filter !== activeFilter) return;
    if (completedSearch.query.length < 2) return;

    const { filter, hits, query } = completedSearch;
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
  class="h-full w-full max-w-full overflow-x-hidden outline-none ring-0 ring-transparent focus-visible:ring-0"
  shouldFilter={false}
>
  <div class="flex h-full w-full max-w-full flex-col overflow-x-hidden">
    <div class="flex w-full items-center gap-4 border-b p-4">
      {#if !searchQuery.loading}
        <Search class="size-6 text-muted-foreground" />
      {:else if searchCleaned.length > 0}
        <LoaderCircle class="size-6 animate-spin text-muted-foreground" />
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
    <div class="flex w-full items-center gap-1 border-b px-4 py-2">
      <FilterChip key="everything" {multiToggleState} {send} {receive}>Everything</FilterChip>
      <FilterChip key="conversations" {multiToggleState} {send} {receive}>Conversations</FilterChip>
      <FilterChip key="people" {multiToggleState} {send} {receive}>People</FilterChip>
      <FilterChip key="circles" {multiToggleState} {send} {receive}>Circles</FilterChip>
    </div>

    <Command.List class="h-full max-h-full max-w-full overflow-x-hidden px-2">
      {#if searchCleaned.length === 0}
        <SearchEmpty />
      {:else if !searchQuery.loading}
        <Command.Empty>No results found.</Command.Empty>
      {/if}
      <VList data={searchQuery?.current?.hits ?? []} getKey={({ id }) => id} class="mt-2 h-full">
        {#snippet children(hit)}
          <ResultItem
            hit={hit as Hit<MeiliSearchDocument>}
            hitType={hit._federation!.indexUid as MeiliIndexName}
            query={searchCleaned}
          />
        {/snippet}
      </VList>
    </Command.List>
  </div>
</Command.Root>
