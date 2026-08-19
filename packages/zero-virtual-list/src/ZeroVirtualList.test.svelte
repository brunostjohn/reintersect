<script lang="ts">
  import type { Row, StartRow } from "#__test__/rowSource";
  import type {
    GetQueryReturnType,
    ListDir,
    OverlayGeometry,
    PageQueryOptions,
    ZeroVirtualListController,
  } from "./props";
  import { pageMarker } from "#__test__/zeroQueryMock.svelte";
  import OverlayProbe from "./OverlayProbe.test.svelte";
  import RowProbe from "./RowProbe.test.svelte";
  import ZeroVirtualList from "./ZeroVirtualList.svelte";

  interface Props {
    scroller: HTMLElement;
    count?: number;
    pageSize?: number;
    itemSize?: number;
    listDir?: ListDir;
    permalinkID?: string | null;
    listContextParams?: unknown;
    onPageQuery?: (page: PageQueryOptions<StartRow>) => void;
    overlayEnabled?: boolean;
    overlayTrackedKey?: string;
  }

  const {
    scroller,
    pageSize = 10,
    itemSize = 24,
    listDir,
    permalinkID = null,
    listContextParams = { list: "harness" },
    onPageQuery,
    overlayEnabled = false,
    overlayTrackedKey = "r1",
  }: Props = $props();

  let controller = $state.raw<ZeroVirtualListController<Row>>();
  let overlayProbe: OverlayProbe | null = $state.raw(null);
  let geometryRef: OverlayGeometry | undefined;

  export const handle = () => controller;
  export const overlayGeometry = () => geometryRef;
  export const overlayHold = (key: string) => overlayProbe?.holdKey(key);
  export const rowRemeasure = (element: HTMLElement) => overlayProbe?.remeasureElement(element);

  const captureGeometry = (geometry: OverlayGeometry) => (_node: HTMLElement) => {
    geometryRef = geometry;
  };

  const neighbourMark = (value: Row | null | undefined) => {
    if (value === undefined) return "edge";
    if (value === null) return "unknown";
    return "row";
  };
</script>

{#snippet overlaySnippet(geometry: OverlayGeometry)}
  <div
    data-testid="overlay-probe"
    style:position="absolute"
    style:top="{geometry.topOf(overlayTrackedKey) ?? -1}px"
    style:height="{geometry.sizeOf(overlayTrackedKey) ?? 0}px"
    {@attach captureGeometry(geometry)}
  >
    <OverlayProbe bind:this={overlayProbe} />
  </div>
{/snippet}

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
  {listContextParams}
  {listDir}
  {pageSize}
  {itemSize}
  {permalinkID}
  class="harness-tiles"
  overlay={overlayEnabled ? overlaySnippet : undefined}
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
