<script lang="ts">
  import { useZeroQuery } from "$lib/components/zero";
  import { mySearches } from "@reintersect/backend/zeroSchema";
  import { Command } from "@reintersect/ui";
  import { Search } from "@reintersect/ui/icons";

  interface Props {
    onSelect?: (query: string) => void;
  }
  const { onSelect }: Props = $props();

  let limit = $state<number | undefined>(undefined);
  const searchQuery = useZeroQuery((auth) => mySearches(auth, { limit }));
</script>

<Command.Group heading="Recent Searches">
  {#each searchQuery.current as search (search.id)}
    <Command.Item value={search.id} onSelect={() => onSelect?.(search.query)}>
      <Search class="size-4 shrink-0 opacity-50" />
      {search.query}
    </Command.Item>
  {/each}
</Command.Group>
