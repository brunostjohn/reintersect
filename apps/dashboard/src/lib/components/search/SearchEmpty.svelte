<script lang="ts">
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { Command } from "@reintersect/ui";
  import RecentSearchResolver from "./RecentSearchResolver.svelte";

  let limit = $state<number | undefined>(30);
  const searchQuery = useZeroQuery((ctx) => queries.searches({ memberId: ctx.memberId, limit }));
  const dedupedQueries = $derived(
    searchQuery.current.filter(
      (search, index, self) =>
        index === self.findIndex((t) => t.selectedPost?.id === search.selectedPost?.id) ||
        index === self.findIndex((t) => t.selectedCircle?.id === search.selectedCircle?.id) ||
        index === self.findIndex((t) => t.selectedMember?.id === search.selectedMember?.id)
    )
  );
</script>

{#if searchQuery.current && searchQuery.current.length > 0}
  <Command.Group heading="Recent searches">
    {#each dedupedQueries as search (search.id)}
      <RecentSearchResolver item={search} />
    {/each}
  </Command.Group>
{/if}
