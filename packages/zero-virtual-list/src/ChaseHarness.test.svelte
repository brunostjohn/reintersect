<script lang="ts">
  import type { Row, StartRow } from "#__test__/rowSource";
  import type {
    GetQueryReturnType,
    InitialAnchor,
    ListDir,
    PageQueryOptions,
    ZeroVirtualListController,
  } from "./props";
  import { pageMarker } from "#__test__/zeroQueryMock.svelte";
  import ZeroVirtualList from "./ZeroVirtualList.svelte";

  interface Props {
    scroller: HTMLElement;
    pageSize: number;
    itemSize: number;
    listDir: ListDir;
    initialAnchor?: InitialAnchor;
    permalinkID?: string | null;
    stationaryReader?: boolean;
    hiddenRowKeys?: () => ReadonlySet<string> | undefined;
  }

  const {
    scroller,
    pageSize,
    itemSize,
    listDir,
    initialAnchor,
    permalinkID = null,
    stationaryReader = false,
    hiddenRowKeys,
  }: Props = $props();

  let controller = $state.raw<ZeroVirtualListController<Row, StartRow>>();

  export const handle = () => controller;
</script>

<ZeroVirtualList
  bind:controller
  getScrollElement={() => scroller}
  getPageQuery={(page: PageQueryOptions<StartRow>) => ({
    query: pageMarker("page", page) as unknown as GetQueryReturnType<Row>,
  })}
  getSingleQuery={({ id }) => ({
    query: pageMarker("single", { dir: "single", limit: 1, start: { id } }) as unknown as GetQueryReturnType<
      Row | undefined
    >,
  })}
  toStartRow={(row) => ({ id: row.id, createdAt: row.createdAt })}
  getRowKey={(row) => row.id}
  hiddenRowKeys={hiddenRowKeys?.()}
  listContextParams={{ list: "chase" }}
  {listDir}
  {initialAnchor}
  {permalinkID}
  {stationaryReader}
  {pageSize}
  {itemSize}
>
  {#snippet children(item)}
    <div data-testid="row-{item.id}">{item.id}</div>
  {/snippet}
</ZeroVirtualList>
