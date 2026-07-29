<script lang="ts">
  import Sticker from "@lucide/svelte/icons/sticker";
  import { Command } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import RecentSearchResolver from "$lib/components/search/RecentSearchResolver.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const limit = $state<number | undefined>(30);
  const searchQuery = useZeroQuery(() => queries.searches({ limit }));
  const dedupedQueries = $derived(
    searchQuery.current.filter(
      (search, index, self) =>
        index === self.findIndex((t) => t.selectedPost?.id === search.selectedPost?.id) ||
        index === self.findIndex((t) => t.selectedCircle?.id === search.selectedCircle?.id) ||
        index === self.findIndex((t) => t.selectedMember?.id === search.selectedMember?.id),
    ),
  );
</script>

{#if searchQuery.current && searchQuery.current.length > 0}
  <Command.Group heading="Recent searches">
    {#each dedupedQueries as search (search.id)}
      <RecentSearchResolver item={search} />
    {/each}
  </Command.Group>
{:else}
  <div
    class="flex h-48 flex-col items-center justify-center gap-1 p-10 text-center text-muted-foreground"
  >
    <Sticker aria-hidden="true" class="mb-2 size-10" />
    <p class="text-lg font-semibold">Search your workspace</p>
    <p class="text-sm">Find conversations, people, and circles.</p>
  </div>
{/if}
