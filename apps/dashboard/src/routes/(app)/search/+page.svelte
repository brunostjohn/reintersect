<script lang="ts">
  import { Search, LoaderCircle } from "@reintersect/ui/icons";
  import { Meilisearch, type Hit } from "meilisearch";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useQueryMultiToggleState, useTitle } from "$lib/hooks";
  import { onMount } from "svelte";
  import { resource } from "runed";
  import { FilterChip, ResultItem, SearchEmpty } from "$lib/components/search";
  import type { MeiliIndexDocument, MeiliIndexName } from "@reintersect/backend/meilisearch";
  import { Command } from "@reintersect/ui";
  import { crossfade, fade } from "svelte/transition";
  import { MEILISEARCH_URL } from "$lib/constants";
  import { VList } from "virtua/svelte";

  const authContext = useAuthContext();

  const meili = $derived(
    authContext.meilisearchToken
      ? new Meilisearch({
          host: MEILISEARCH_URL,
          apiKey: authContext.meilisearchToken,
        })
      : undefined
  );

  let search = $state("");
  let searchCleaned = $derived(search.trim());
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

  const getQueriesByFilter = (search: string) => {
    if (multiToggleState.get("conversations"))
      return [
        {
          indexUid: "posts",
          q: search,
          showMatchesPosition: true,
        },
      ];

    if (multiToggleState.get("people"))
      return [
        {
          indexUid: "members",
          q: search,
        },
      ];

    if (multiToggleState.get("circles"))
      return [
        {
          indexUid: "circles",
          q: search,
        },
      ];

    return [
      {
        indexUid: "members",
        q: search,
      },
      {
        indexUid: "circles",
        q: search,
      },
      {
        indexUid: "posts",
        q: search,
        showMatchesPosition: true,
      },
    ];
  };

  const queriesFilter = $derived(getQueriesByFilter(searchCleaned));

  const searchQuery = resource(
    [() => searchCleaned, () => meili, () => queriesFilter],
    async ([searchGot, meiliGot, queriesFilter], _, { signal }) => {
      if (searchGot.length === 0) return null;
      if (!meiliGot) return null;

      const results = await meiliGot?.multiSearch(
        {
          federation: {},
          queries: queriesFilter,
        },
        {
          signal,
        }
      );

      if (!results) throw new Error("Failed to search");

      return results.hits;
    },
    {
      debounce: 50,
      lazy: true,
    }
  );

  const moveToggleBy = (offset: number) => {
    // Find the current active toggle
    const currentActiveToggle = possibleFilters.find((filter) => multiToggleState.get(filter));

    if (!currentActiveToggle) return;

    // Find the current index
    const currentIndex = possibleFilters.indexOf(currentActiveToggle);

    // Calculate the new index with wrapping
    const newIndex = (currentIndex + offset + possibleFilters.length) % possibleFilters.length;

    // Set the new toggle as active
    multiToggleState.set(possibleFilters[newIndex], true);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.shiftKey && e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      moveToggleBy(-1);
    }

    if (e.shiftKey && e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      moveToggleBy(1);
    }
  };

  const [send, receive] = crossfade({
    fallback: (e) => fade(e, { duration: 100 }),
    duration: 200,
  });

  let hasSelectedFromPreviousSearch = $state(false);

  const handleSearchSelect = (query: string) => {
    search = query;
    searchBox?.focus();
    hasSelectedFromPreviousSearch = true;
  };

  const handleInput = () => {
    hasSelectedFromPreviousSearch = false;
  };
</script>

<Command.Root
  class="h-full w-full max-w-full overflow-x-hidden outline-none ring-0 ring-transparent focus-visible:ring-0"
  shouldFilter={false}
>
  <div class="flex h-full w-full max-w-full flex-col overflow-x-hidden">
    <div class="flex w-full items-center gap-4 border-b p-4">
      {#if !searchQuery.loading}
        <Search class="text-muted-foreground size-6" />
      {:else if searchCleaned.length > 0}
        <LoaderCircle class="text-muted-foreground size-6 animate-spin" />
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
            oninput={handleInput}
          />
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
        <SearchEmpty onSelect={(query) => handleSearchSelect(query)} />
      {:else}
        <Command.Empty>No results found.</Command.Empty>
      {/if}
      <VList data={searchQuery?.current ?? []} getKey={({ id }) => id} class="mt-2 h-full">
        {#snippet children(hit)}
          <ResultItem
            hit={hit as Hit<MeiliIndexDocument>}
            hitType={hit._federation!.indexUid as MeiliIndexName}
            query={searchCleaned}
            {hasSelectedFromPreviousSearch}
          />
        {/snippet}
      </VList>
    </Command.List>
  </div>
</Command.Root>
