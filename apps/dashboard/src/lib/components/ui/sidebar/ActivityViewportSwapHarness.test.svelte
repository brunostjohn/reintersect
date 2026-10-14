<script lang="ts">
  import ActivityViewportPlayground from "./ActivityViewportPlayground.svelte";
  import SidebarSwap from "./SidebarSwap.svelte";

  interface Props {
    inSettings: boolean;
  }

  const { inSettings }: Props = $props();
</script>

<SidebarSwap {inSettings} docked reducedMotion={false} instant>
  {#snippet app()}
    <ActivityViewportPlayground />
  {/snippet}
  {#snippet settings()}
    <nav aria-label="Settings"></nav>
  {/snippet}
</SidebarSwap>
