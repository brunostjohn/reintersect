<script lang="ts">
  import type { ViewChainPart } from "$lib/components/agents/parts/types";
  import CreateConnectionActivity from "$lib/components/agents/parts/CreateConnectionActivity.svelte";
  import { getChainPartActivity } from "$lib/components/agents/parts/chainPartActivity";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";

  interface Props {
    part: ViewChainPart;
    shimmer: boolean;
  }

  const { part, shimmer }: Props = $props();

  const activity = $derived(getChainPartActivity(part));
</script>

{#if part.type === "tool-createConnection"}
  <CreateConnectionActivity {part} {shimmer} />
{:else if activity}
  <PartActivity {activity} {shimmer} />
{/if}
