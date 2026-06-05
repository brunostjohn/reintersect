<script lang="ts">
  import type { MeiliIndexDocument, MeiliIndexName } from "@reintersect/backend/meilisearch";
  import type { SearchFilter } from "$lib/analytics";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import { Command } from "@reintersect/ui";
  import { type Hit, Meilisearch, type MultiSearchQueryWithFederation } from "meilisearch";
  import { resource, useDebounce } from "runed";
  import { onMount } from "svelte";
  import { crossfade, fade } from "svelte/transition";
  import { VList } from "virtua/svelte";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { FilterChip, ResultItem, SearchEmpty } from "$lib/components/search";
  import { MEILISEARCH_URL } from "$lib/constants";
  import { useQueryMultiToggleState, useTitle } from "$lib/hooks";

  const authContext = useAuthContext();

  const meili = $derived(
    authContext.meilisearchToken
      ? new Meilisearch({
          host: MEILISEARCH_URL,
          apiKey: authContext.meilisearchToken,
        })
      : undefined,
  );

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
  const multiToggleState = useQueryMultiToggleState("everything", possibleFilters);
  const activeFilter = $derived(
    possibleFilters.find((filter) => multiToggleState.get(filter)) ?? "everything",
  );

  const getQueriesByFilter = (searchTerm: string) => {
    if (multiToggleState.get("conversations"))
      return [
        {
          indexUid: "posts",
          q: searchTerm,
          showMatchesPosition: true,
          hybrid: {
            embedder: "posts-openai",
          },
        },
      ] satisfies MultiSearchQueryWithFederation[];

    if (multiToggleState.get("people"))
      return [
        {
          indexUid: "members",
          q: searchTerm,
        },
      ] satisfies MultiSearchQueryWithFederation[];

    if (multiToggleState.get("circles"))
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
      },
      {
        indexUid: "circles",
        q: searchTerm,
      },
      {
        indexUid: "posts",
        q: searchTerm,
        showMatchesPosition: true,
        hybrid: {
          embedder: "posts-openai",
        },
      },
    ] satisfies MultiSearchQueryWithFederation[];
  };

  const queriesFilter = $derived(getQueriesByFilter(searchCleaned));

  const searchQuery = resource(
    [() => searchCleaned, () => meili, () => queriesFilter, () => activeFilter],
    async ([searchGot, meiliGot, queriesForRequest, filterForRequest], _, { signal }) => {
      if (searchGot.length === 0) return null;
      if (!meiliGot) return null;

      const results = await meiliGot?.multiSearch(
        {
          federation: { limit: 50 },
          queries: queriesForRequest,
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

  const trackSearch = useDebounce((query: string, filter: SearchFilter, resultCount: number) => {
    const key = `${filter}:${query}`;
    if (trackedSearches.has(key)) return;

    trackedSearches.add(key);
    analytics.capture("search_performed", {
      filter,
      query_length: query.length,
      result_count: resultCount,
    });
  }, 1000);

  $effect(() => {
    const completedSearch = searchQuery.current;

    if (!completedSearch || searchQuery.loading) return;
    if (completedSearch.query !== searchCleaned || completedSearch.filter !== activeFilter) return;
    if (completedSearch.query.length < 2) return;

    const key = `${completedSearch.filter}:${completedSearch.query}`;
    if (trackedSearches.has(key)) return;

    void trackSearch(completedSearch.query, completedSearch.filter, completedSearch.hits.length);

    if (completedSearch.hits.length === 0 && !trackedSearchEmptyStates.has(key)) {
      trackedSearchEmptyStates.add(key);
      analytics.capture("empty_state_shown", {
        filter: completedSearch.filter,
        kind: "search_results",
        query_length: completedSearch.query.length,
      });
    }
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
      {:else}
        <Command.Empty>No results found.</Command.Empty>
      {/if}
      <VList data={searchQuery?.current?.hits ?? []} getKey={({ id }) => id} class="mt-2 h-full">
        {#snippet children(hit)}
          <ResultItem
            hit={hit as Hit<MeiliIndexDocument>}
            hitType={hit._federation!.indexUid as MeiliIndexName}
            query={searchCleaned}
          />
        {/snippet}
      </VList>
    </Command.List>
  </div>
</Command.Root>
