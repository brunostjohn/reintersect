<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import SidebarSwap from "./SidebarSwap.svelte";
  import StaticItems from "./StaticItems.svelte";

  interface Props {
    swap?: boolean;
  }

  const { swap = false }: Props = $props();
</script>

<Sidebar.Provider>
  {#if swap}
    <SidebarSwap inSettings={false} docked reducedMotion={false}>
      {#snippet app()}
        <StaticItems />
      {/snippet}
      {#snippet settings()}
        <nav aria-label="Settings sidebar"></nav>
      {/snippet}
    </SidebarSwap>
  {:else}
    <StaticItems />
  {/if}
</Sidebar.Provider>
