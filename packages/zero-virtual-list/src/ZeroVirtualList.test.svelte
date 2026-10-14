<script lang="ts">
  import type { Row, StartRow } from "#__test__/rowSource";
  import type {
    GetQueryReturnType,
    ListDir,
    PageQueryOptions,
    ZeroVirtualListController,
  } from "./props";
  import { neighbourMark } from "#__test__/rowSource";
  import { pageMarker } from "#__test__/zeroQueryMock.svelte";
  import RowProbe from "./RowProbe.test.svelte";
  import ZeroVirtualList from "./ZeroVirtualList.svelte";

  interface Props {
    scroller: HTMLElement;
    count?: number;
    pageSize?: number;
    itemSize?: number;
    viewportInsetTop?: number;
    viewportInsetBottom?: number;
    endInset?: number;
    listDir?: ListDir;
    permalinkID?: string | null;
    listContextParams?: unknown;
    onPageQuery?: (page: PageQueryOptions<StartRow>) => void;
    followKey?: string;
    groupEndKey?: (row: Row) => string | undefined;
    pins?: () => ReadonlyArray<string> | undefined;
  }

  const {
    scroller,
    pageSize = 10,
    itemSize = 24,
    viewportInsetTop,
    viewportInsetBottom,
    endInset,
    listDir,
    permalinkID = null,
    listContextParams = { list: "harness" },
    onPageQuery,
    followKey,
    groupEndKey,
    pins,
  }: Props = $props();

  let controller = $state.raw<ZeroVirtualListController<Row>>();

  $effect(() => {
    if (!(followKey && controller?.loadedRows.length)) return;
    if (controller.followingKey === followKey) return;
    controller.followKey(followKey);
  });

  export const handle = () => controller;
</script>

<ZeroVirtualList
  bind:controller
  getScrollElement={() => scroller}
  getPageQuery={(page: PageQueryOptions<StartRow>) => {
    onPageQuery?.(page);
    return { query: pageMarker("page", page) as unknown as GetQueryReturnType<Row> };
  }}
  getSingleQuery={({ id }) => ({
    query: pageMarker("single", { dir: "single", limit: 1, start: { id } }) as unknown as GetQueryReturnType<
      Row | undefined
    >,
  })}
  toStartRow={(row) => ({ id: row.id, createdAt: row.createdAt })}
  getRowKey={(row) => row.id}
  {groupEndKey}
  {listContextParams}
  {listDir}
  {pageSize}
  {itemSize}
  {viewportInsetTop}
  {viewportInsetBottom}
  {endInset}
  {permalinkID}
  pinnedRowKeys={pins?.()}
  class="harness-tiles"
>
  {#snippet children(item, index, previousItem, nextItem)}
    <div
      data-testid="row-{item.id}"
      data-prev={neighbourMark(previousItem)}
      data-next={neighbourMark(nextItem)}
    >
      {item.id}
      {#if index === 0}
        <RowProbe />
      {/if}
    </div>
  {/snippet}
  {#snippet listSkeleton()}
    <div data-testid="list-skeleton"></div>
  {/snippet}
  {#snippet empty()}
    <div data-testid="empty"></div>
  {/snippet}
  {#snippet permalinkNotFound()}
    <div data-testid="permalink-not-found"></div>
  {/snippet}
  {#snippet error(details)}
    <div data-testid="query-error">{details.type}</div>
  {/snippet}
</ZeroVirtualList>
