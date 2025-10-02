<script lang="ts">
  import { Search, LoaderCircle } from "@reintersect/ui/icons";
  import { Meilisearch, type MultiSearchResult } from "meilisearch";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useQueryMultiToggleState, useTitle } from "$lib/hooks";
  import { onMount } from "svelte";
  import { resource } from "runed";
  import { getMeiliIndexName } from "$lib/constants";
  import { FilterChip, ResultGroup } from "$lib/components/search";
  import type { MeiliIndexDocument } from "@reintersect/backend/meilisearch";

  const authContext = useAuthContext();

  const meili = $derived(
    authContext.meilisearchToken
      ? new Meilisearch({
          host: "https://edge.meilisearch.com",
          apiKey: authContext.meilisearchToken,
        })
      : undefined
  );

  let search = $state("");
  let searchBox = $state<HTMLInputElement | null>(null);

  useTitle((titleStore) => {
    titleStore.title = "Search | Reintersect";
  });

  onMount(() => {
    if (searchBox) {
      searchBox.focus();
    }
  });

  const searchQuery = resource(
    [() => search, () => meili],
    async ([searchGot, meiliGot], _, { signal }) => {
      const results = await meiliGot?.multiSearch(
        {
          queries: [
            {
              indexUid: getMeiliIndexName("members"),
              q: searchGot,
              limit: 1000,
            },
            {
              indexUid: getMeiliIndexName("circles"),
              q: searchGot,
              limit: 1000,
            },
            {
              indexUid: getMeiliIndexName("posts"),
              q: searchGot,
              limit: 1000,
              showMatchesPosition: true,
            },
          ],
        },
        {
          signal,
        }
      );

      if (!results) throw new Error("Failed to search");

      return results.results;
    },
    {}
  );

  const possibleFilters = ["everything", "conversations", "people", "circles"] as const;
  const multiToggleState = useQueryMultiToggleState("everything", possibleFilters);

  const normaliseIndexUid = (indexUid: string) => {
    return indexUid
      .replace(/-local-dev$/, "")
      .replace(/-production$/, "")
      .replace(/-staging$/, "") as "members" | "circles" | "posts";
  };

  const indexUidToFilterKey = (indexUid: string) => {
    if (indexUid === "members") return "people";
    if (indexUid === "circles") return "circles";
    if (indexUid === "posts") return "conversations";
    throw new Error(`Invalid index uid: ${indexUid}`);
  };
</script>

<div class="flex h-full w-full flex-col">
  <div class="flex w-full items-center gap-4 border-b p-4">
    {#if !searchQuery.loading}
      <Search class="text-muted-foreground size-6" />
    {:else}
      <LoaderCircle class="text-muted-foreground size-6 animate-spin" />
    {/if}
    <input
      type="text"
      class="h-full w-full bg-transparent text-lg outline-none ring-0 ring-transparent placeholder:text-lg"
      placeholder="Search or ask a question..."
      bind:value={search}
      bind:this={searchBox}
    />
  </div>
  <div class="flex w-full items-center gap-1 border-b px-4 py-2">
    <FilterChip key="everything" {multiToggleState}>Everything</FilterChip>
    <FilterChip key="conversations" {multiToggleState}>Conversations</FilterChip>
    <FilterChip key="people" {multiToggleState}>People</FilterChip>
    <FilterChip key="circles" {multiToggleState}>Circles</FilterChip>
  </div>
  <div class="overflow-y-auto overflow-x-hidden">
    {#each (searchQuery?.current as MultiSearchResult<MeiliIndexDocument>[]) ?? [] as { indexUid, hits }, index (indexUid)}
      <ResultGroup
        indexUid={normaliseIndexUid(indexUid)}
        {hits}
        {index}
        isDisplayed={multiToggleState.get(indexUidToFilterKey(normaliseIndexUid(indexUid))) ||
          multiToggleState.get("everything")}
      />
    {/each}
  </div>
</div>
