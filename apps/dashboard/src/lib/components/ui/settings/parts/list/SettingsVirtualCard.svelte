<script lang="ts" generics="TRow, TStartRow">
  import type { Snippet } from "svelte";
  import type {
    GetPageQuery,
    GetSingleQuery,
    RowKey,
    ZeroVirtualListController,
  } from "$lib/components/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  interface Props {
    label: string;
    historyKey: string;
    listContextParams: unknown;
    getPageQuery: GetPageQuery<TRow, TStartRow>;
    getSingleQuery: GetSingleQuery<TRow>;
    toStartRow: (row: TRow) => TStartRow;
    getRowKey: (row: TRow) => RowKey;
    pageSize: number;
    itemSize: number;
    controller?: ZeroVirtualListController<TRow, TStartRow>;
    lead?: Snippet;
    row: Snippet<[row: TRow, divided: boolean]>;
    skeletonRows: Snippet<[framed: boolean]>;
    errorState: Snippet<[framed: boolean]>;
    emptyState: Snippet;
  }

  let {
    label,
    historyKey,
    listContextParams,
    getPageQuery,
    getSingleQuery,
    toStartRow,
    getRowKey,
    pageSize,
    itemSize,
    controller = $bindable(),
    lead,
    row,
    skeletonRows,
    errorState,
    emptyState,
  }: Props = $props();

  const appShell = useAppShellContext();

  const hasRows = $derived((controller?.loadedRows.length ?? 0) > 0);
  const framed = $derived(hasRows || lead !== undefined);
</script>

<!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label applies once loaded rows make this a list -->
<div
  class={["@container", framed && "overflow-clip rounded-xl border border-muted-foreground/20"]}
  role={framed ? "list" : undefined}
  aria-label={framed ? label : undefined}
>
  {@render lead?.()}

  <ZeroVirtualList
    bind:controller
    getScrollElement={() => appShell.mainContent}
    {historyKey}
    {listContextParams}
    {getPageQuery}
    {getSingleQuery}
    {toStartRow}
    {getRowKey}
    {pageSize}
    {itemSize}
  >
    {#snippet children(item, _index, previousItem)}
      {@render row(item, previousItem !== undefined || lead !== undefined)}
    {/snippet}

    {#snippet listSkeleton()}
      {@render skeletonRows(lead === undefined)}
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet error()}
      {@render errorState(lead === undefined)}
    {/snippet}

    {#snippet empty()}
      {#if lead === undefined}
        {@render emptyState()}
      {/if}
    {/snippet}
  </ZeroVirtualList>
</div>
