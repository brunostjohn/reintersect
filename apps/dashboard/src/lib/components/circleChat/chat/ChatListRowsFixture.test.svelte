<script module lang="ts">
  export interface ChatListFixtureState {
    provenEnd: boolean;
    complete: boolean;
    openingPending: boolean;
  }

  const SETTLED: ChatListFixtureState = { provenEnd: true, complete: true, openingPending: false };
</script>

<script lang="ts">
  import type { CircleChatStreamRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { ZeroVirtualListController } from "$lib/components/zero";

  interface Props {
    rows: ReadonlyArray<CircleChatStreamRow>;
    state?: ChatListFixtureState;
    getRowKey: (row: CircleChatStreamRow) => string;
    children: Snippet<
      [
        CircleChatStreamRow,
        number,
        CircleChatStreamRow | null | undefined,
        CircleChatStreamRow | null | undefined,
      ]
    >;
    controller?: ZeroVirtualListController<CircleChatStreamRow>;
  }

  let { rows, state = SETTLED, getRowKey, children, controller = $bindable() }: Props = $props();

  $effect.pre(() => {
    controller = {
      get loadedRows() {
        return rows;
      },
      get total() {
        return rows.length;
      },
      provenStart: true,
      get provenEnd() {
        return state.provenEnd;
      },
      get complete() {
        return state.complete;
      },
      get openingPending() {
        return state.openingPending;
      },
      navigationPending: false,
      navigationFailed: false,
      error: undefined,
      ensureVisible: () => undefined,
      navigateToKey: () => undefined,
      navigateToEnd: () => undefined,
    } as unknown as ZeroVirtualListController<CircleChatStreamRow>;
  });
</script>

{#each rows as row, index (getRowKey(row))}
  <div data-vrow-key={getRowKey(row)}>
    {@render children(row, index, rows[index - 1], rows[index + 1])}
  </div>
{/each}
