<script lang="ts" module>
  export interface PublicLinksListRow {
    readonly id: string;
  }
</script>

<script lang="ts" generics="TRow extends PublicLinksListRow, TStartRow">
  import type { PublicLinkListItem } from "$lib/components/publicLinks/types";
  import type {
    GetPageQuery,
    GetSingleQuery,
    ZeroVirtualListController,
  } from "$lib/components/zero";
  import type { PublicLinksCopySurface } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { PUBLIC_LINKS_PAGE_SIZE } from "@reintersect/zero";
  import { Option } from "effect";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { PUBLIC_LINK_ROW_SIZE } from "./constants";
  import PublicLinkRow from "./PublicLinkRow.svelte";
  import PublicLinksListEmpty from "./PublicLinksListEmpty.svelte";
  import PublicLinksListError from "./PublicLinksListError.svelte";
  import PublicLinksListSkeleton from "./PublicLinksListSkeleton.svelte";

  interface Props {
    label: string;
    emptyTitle: string;
    emptyBody: string;
    surface: PublicLinksCopySurface;
    historyKey: string;
    getPageQuery: GetPageQuery<TRow, TStartRow>;
    getSingleQuery: GetSingleQuery<TRow>;
    toStartRow: (row: TRow) => TStartRow;
    toItem: (row: TRow) => Option.Option<PublicLinkListItem>;
    showSharer?: boolean;
    onStop: (item: PublicLinkListItem) => void;
  }

  const {
    label,
    emptyTitle,
    emptyBody,
    surface,
    historyKey,
    getPageQuery,
    getSingleQuery,
    toStartRow,
    toItem,
    showSharer = false,
    onStop,
  }: Props = $props();

  const appShell = useAppShellContext();

  let controller = $state.raw<ZeroVirtualListController<TRow, TStartRow>>();

  const hasRows = $derived((controller?.loadedRows.length ?? 0) > 0);
</script>

<!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label applies once loaded rows make this a list -->
<div
  class={[
    "@container",
    hasRows && "overflow-clip rounded-xl border border-muted-foreground/20",
  ]}
  role={hasRows ? "list" : undefined}
  aria-label={hasRows ? label : undefined}
>
  <ZeroVirtualList
    bind:controller
    getScrollElement={() => appShell.mainContent}
    {historyKey}
    listContextParams={{ historyKey }}
    {getPageQuery}
    {getSingleQuery}
    {toStartRow}
    getRowKey={({ id }) => id}
    pageSize={PUBLIC_LINKS_PAGE_SIZE}
    itemSize={PUBLIC_LINK_ROW_SIZE}
  >
    {#snippet children(row, _index, previousRow)}
      {@const item = toItem(row)}
      {#if Option.isSome(item)}
        <PublicLinkRow
          item={item.value}
          divided={previousRow !== undefined}
          {surface}
          {showSharer}
          {onStop}
        />
      {/if}
    {/snippet}

    {#snippet listSkeleton()}
      <PublicLinksListSkeleton />
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet error()}
      <PublicLinksListError />
    {/snippet}

    {#snippet empty()}
      <PublicLinksListEmpty title={emptyTitle} body={emptyBody} />
    {/snippet}
  </ZeroVirtualList>
</div>
