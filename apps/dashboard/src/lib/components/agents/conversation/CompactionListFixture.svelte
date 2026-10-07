<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AgentEventRow } from "$lib/components/agents/model";
  import type { ZeroVirtualListController } from "$lib/components/zero";

  interface Props {
    tailRows: readonly AgentEventRow[];
    getRowKey: (row: AgentEventRow) => string;
    children: Snippet<
      [AgentEventRow, number, AgentEventRow | null | undefined, AgentEventRow | null | undefined]
    >;
    listSkeleton?: Snippet;
    showListSkeleton?: boolean;
    controller?: ZeroVirtualListController<AgentEventRow>;
  }

  const SPAN_SIZE = 640;

  let {
    tailRows,
    getRowKey,
    children,
    listSkeleton,
    showListSkeleton = false,
    controller = $bindable(),
  }: Props = $props();

  $effect.pre(() => {
    controller = {
      loadedRows: tailRows,
      spanOf: (key: string) => {
        const startIndex = tailRows.findIndex((row) => getRowKey(row) === key);

        return startIndex === -1
          ? undefined
          : { startIndex, endIndex: startIndex, start: 0, end: SPAN_SIZE, size: SPAN_SIZE };
      },
    } as unknown as ZeroVirtualListController<AgentEventRow>;
  });
</script>

{#if showListSkeleton}
  {@render listSkeleton?.()}
{/if}

{#each tailRows as event, index (event.id)}
  <div data-vrow-key={getRowKey(event)}>
    {@render children(event, index, tailRows[index - 1], tailRows[index + 1])}
  </div>
{/each}
