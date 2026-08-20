<script lang="ts">
  import type { Row, StartRow } from "#__test__/rowSource";
  import type { GetQueryReturnType, PageQueryOptions, ZeroVirtualListController } from "./props";
  import { neighbourMark } from "#__test__/rowSource";
  import { pageMarker } from "#__test__/zeroQueryMock.svelte";
  import ZeroVirtualListTailed from "./ZeroVirtualListTailed.svelte";

  interface Props {
    scroller: HTMLElement;
    tailRows: readonly Row[];
    endInset?: number;
    pageSize?: number;
    itemSize?: number;
  }

  const { scroller, tailRows, endInset, pageSize = 10, itemSize = 24 }: Props = $props();

  let controller = $state.raw<ZeroVirtualListController<Row>>();

  export const handle = () => controller;
</script>

<ZeroVirtualListTailed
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
  listContextParams={{ list: "tailed-harness" }}
  listDir="forward"
  initialAnchor="end"
  {tailRows}
  {endInset}
  {pageSize}
  {itemSize}
>
  {#snippet children(item, _index, previousItem, nextItem)}
    <div
      data-testid="row-{item.id}"
      data-kind={item.kind}
      data-prev={neighbourMark(previousItem)}
      data-next={neighbourMark(nextItem)}
    >
      {item.id}
    </div>
  {/snippet}
  {#snippet empty()}
    <div data-testid="empty"></div>
  {/snippet}
</ZeroVirtualListTailed>
