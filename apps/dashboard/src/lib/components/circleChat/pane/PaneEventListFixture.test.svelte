<script lang="ts">
  import type { CircleChatPaneEventRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { ZeroVirtualListController } from "$lib/components/zero";

  type PaneEvent = CircleChatPaneEventRow;

  interface Props {
    rows: ReadonlyArray<PaneEvent>;
    getRowKey: (row: PaneEvent) => string;
    children: Snippet<
      [PaneEvent, number, PaneEvent | null | undefined, PaneEvent | null | undefined]
    >;
    empty?: Snippet;
    controller?: ZeroVirtualListController<PaneEvent>;
  }

  let { rows, getRowKey, children, empty, controller = $bindable() }: Props = $props();

  $effect.pre(() => {
    controller = {
      get loadedRows() {
        return rows;
      },
      get total() {
        return rows.length;
      },
      provenStart: true,
      provenEnd: true,
      complete: true,
      openingPending: false,
      error: undefined,
      ensureVisible: () => undefined,
      navigateToKey: () => undefined,
      scrollToStart: () => undefined,
    } as unknown as ZeroVirtualListController<PaneEvent>;
  });
</script>

{#if rows.length === 0}
  {@render empty?.()}
{:else}
  {#each rows as row, index (getRowKey(row))}
    <div data-vrow-key={getRowKey(row)}>
      {@render children(row, index, rows[index - 1], rows[index + 1])}
    </div>
  {/each}
{/if}
