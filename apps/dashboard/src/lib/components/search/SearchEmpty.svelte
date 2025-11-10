<script lang="ts">
  import { useZeroQuery } from "$lib/components/zero";
  import { mySearches } from "@reintersect/backend/zeroSchema";
  import { Command } from "@reintersect/ui";
  import RecentSearchResolver from "./RecentSearchResolver.svelte";

  let limit = $state<number | undefined>(20);
  const searchQuery = useZeroQuery((auth) => mySearches(auth, { memberId: auth.memberId, limit }));
</script>

{#if searchQuery.current.length > 0}
  <Command.Group heading="Recent searches">
    {#each searchQuery.current as search (search.id)}
      <RecentSearchResolver item={search} />
    {/each}
  </Command.Group>
{/if}
