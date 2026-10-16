<script module lang="ts">
  const STACKED_PAGE_SIZE = 5;

  const GRID_MIN_WIDTH_PX = 400;

  type TableFit = "pending" | "both" | "grid" | "stacked";
</script>

<script lang="ts">
  import type { TableAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { TableSort } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import {
    DEFAULT_PAGE_SIZE,
    nextSort,
    pageCount,
    pageOf,
    sortRows,
    stackedTableRows,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import { BROWSER } from "esm-env";
  import { untrack } from "svelte";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import { useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import { DispatchFeedback } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { observeSize } from "#svelte/nodes/blockUi/primitives/sizeObserver.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { provideTableRowMenus, TableRowMenus } from "./rowMenus.svelte.ts";
  import TableCards from "./TableCards.svelte";
  import TableGrid from "./TableGrid.svelte";
  import TablePager from "./TablePager.svelte";
  import TableRowMenuHost from "./TableRowMenuHost.svelte";
  import TableSortMenu from "./TableSortMenu.svelte";

  interface Props {
    attrs: Pick<TableAttrs, "label" | "columns" | "rows" | "pageSize">;
  }

  const { attrs }: Props = $props();

  const session = useIntegrationBlock();
  const live = useBlockUiLive();
  const hydration = useContentHydration();
  const uid = $props.id();

  const feedback = new DispatchFeedback();
  const rowMenus = new TableRowMenus(live);
  let fit = $state<TableFit>(BROWSER && untrack(() => hydration.current) ? "pending" : "both");
  let sort = $state<TableSort>();
  let page = $state(0);
  let cardPage = $state(0);
  const pageSize = $derived(attrs.pageSize ?? DEFAULT_PAGE_SIZE);
  const pages = $derived(pageCount(attrs.rows.length, pageSize));
  const currentPage = $derived(Math.min(page, pages - 1));
  const cardPageSize = $derived(Math.min(pageSize, STACKED_PAGE_SIZE));
  const cardPages = $derived(pageCount(attrs.rows.length, cardPageSize));
  const currentCardPage = $derived(Math.min(cardPage, cardPages - 1));
  const sorted = $derived(sortRows({ rows: attrs.rows, columns: attrs.columns, sort }));
  const visible = $derived(pageOf({ rows: sorted, page: currentPage, pageSize }));
  const cards = $derived(
    stackedTableRows({
      columns: attrs.columns,
      rows: pageOf({ rows: sorted, page: currentCardPage, pageSize: cardPageSize }),
    }),
  );
  const sortable = $derived(Array.filter(attrs.columns, (column) => column.sortable === true));
  const menus = $derived(
    session !== undefined &&
      session.mode.kind !== "static" &&
      attrs.rows.some((row) => (row.menu?.length ?? 0) > 0),
  );

  const showsStacked = $derived(fit === "both" || fit === "stacked");
  const showsGrid = $derived(fit === "both" || fit === "grid");

  provideTableRowMenus(rowMenus);

  const fitWidth: Attachment<HTMLElement> = (element) => {
    const choose = () => {
      const { width } = element.getBoundingClientRect();

      if (width > 0) fit = width >= GRID_MIN_WIDTH_PX ? "grid" : "stacked";
      else if (fit === "pending") fit = "both";
    };

    untrack(choose);
    if (!live.current) return;

    return observeSize(element, choose);
  };

  const sortTo = (next: TableSort | undefined) => {
    sort = next;
    page = 0;
    cardPage = 0;
  };
</script>

<div
  class="notiptap @container/table flex min-w-0 flex-col gap-2"
  data-type="uiTable"
  data-table-fit={fit}
  {@attach fitWidth}
>
  <BlockUiLabel
    id="{uid}-caption"
    labelRole="title"
    text={attrs.label}
    as="p"
    class={cn(BLOCK_UI_TYPE.label, "m-0 text-foreground")}
  />
  {#if cards.length > 0 && showsStacked}
    <div
      class={cn("flex min-w-0 flex-col gap-2", fit === "both" && "@[400px]/table:hidden")}
      data-table-layout="stacked"
    >
      {#if sortable.length > 0 && attrs.rows.length > 1}
        <TableSortMenu columns={sortable} {sort} onSort={sortTo} />
      {/if}
      <TableCards {cards} {menus} labelledBy="{uid}-caption" />
      {#if cardPages > 1}
        <TablePager
          page={currentCardPage}
          pages={cardPages}
          total={attrs.rows.length}
          onPage={(next) => (cardPage = next)}
        />
      {/if}
    </div>
  {/if}
  {#if showsGrid}
    <div
      class={cn("min-w-0 flex-col gap-2", fit === "both" ? "hidden @[400px]/table:flex" : "flex")}
      data-table-layout="grid"
    >
      <TableGrid
        columns={attrs.columns}
        rows={visible}
        {sort}
        {menus}
        labelledBy="{uid}-caption"
        onSort={(key) => sortTo(nextSort(sort, key))}
      />
      {#if pages > 1}
        <TablePager
          page={currentPage}
          {pages}
          total={attrs.rows.length}
          onPage={(next) => (page = next)}
        />
      {/if}
    </div>
  {/if}
  {#if attrs.rows.length === 0}
    <p class={cn(BLOCK_UI_TYPE.meta, "m-0")}>{m.integration_blocks_data_table_empty()}</p>
  {/if}
  {#if menus}
    <ControlFootnote {feedback} noteId="{uid}-note" />
    {#if live.current}
      <TableRowMenuHost menus={rowMenus} {feedback} />
    {/if}
  {/if}
</div>
