<script lang="ts">
  import type { ComponentProps } from "svelte";
  import type { CallRelationships } from "$lib/components/calls/relationships/types";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import RelationshipsStoryScope from "$lib/components/calls/relationships/RelationshipsStoryScope.svelte";
  import DoorwayCatchUp from "./DoorwayCatchUp.svelte";

  interface Props extends ComponentProps<typeof DoorwayCatchUp> {
    client?: QueryClient;
    relationships?: CallRelationships;
  }

  const { client = new QueryClient(), relationships, ...props }: Props = $props();
</script>

<QueryClientProvider {client}>
  {#if relationships}
    <RelationshipsStoryScope {relationships}>
      <DoorwayCatchUp {...props} />
    </RelationshipsStoryScope>
  {:else}
    <DoorwayCatchUp {...props} />
  {/if}
</QueryClientProvider>
