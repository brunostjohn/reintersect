<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AgentEventRow } from "$lib/components/agents/model";
  import type { ZeroVirtualListController } from "$lib/components/zero";

  interface Props {
    tailRows: readonly AgentEventRow[];
    children: Snippet<
      [AgentEventRow, number, AgentEventRow | null | undefined, AgentEventRow | null | undefined]
    >;
    controller?: ZeroVirtualListController<AgentEventRow>;
  }

  const { tailRows, children }: Props = $props();
</script>

{#each tailRows as event, index (event.id)}
  <div data-vrow-key={event.id}>
    {@render children(event, index, tailRows[index - 1], tailRows[index + 1])}
  </div>
{/each}
