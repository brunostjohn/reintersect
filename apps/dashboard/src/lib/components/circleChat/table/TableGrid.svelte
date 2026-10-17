<script module lang="ts">
  const RIGHT_ALIGNED: ReadonlySet<string> = new Set(["people", "messages"]);
</script>

<script lang="ts">
  import type { CircleChatConversationRow } from "@reintersect/zero";
  import type { SortDirection } from "@tanstack/table-core";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { ConversationTable, TableStartRow } from "./conversationTable.svelte";
  import type { TableItem } from "./tableRows";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { CONVERSATION_TABLE_LIMIT_MAX } from "./conversationTable.svelte";
  import TableFallbackRows from "./TableFallbackRows.svelte";
  import TablePagedRows from "./TablePagedRows.svelte";
  import TableRowCells from "./TableRowCells.svelte";
  import {
    TABLE_CELL,
    TABLE_HEADER_HEIGHT,
    TABLE_INSET,
    TABLE_MIN_WIDTH,
    TABLE_ROW_HEIGHT,
    tableColumnClass,
  } from "./tableLayout";

  interface Props {
    table: ConversationTable;
    hrefFor: (postId: string) => string;
  }

  const { table, hrefFor }: Props = $props();

  let scroller = $state<HTMLDivElement | null>(null);
  let scrolled = $state(false);
  let list = $state.raw<ZeroVirtualListController<CircleChatConversationRow, TableStartRow>>();

  const getScrollElement = () => scroller;
  const phaseShown = $derived(table.columns.includes("phase"));
  const pagedTotal = $derived(list?.provenStart && list.provenEnd ? list.loadedRows.length : null);
  const total = $derived(table.paged ? pagedTotal : table.total);
  const positionKnown = $derived(!table.paged || (list?.provenStart ?? false));

  const ariaSort = (sorted: SortDirection | false) => {
    if (sorted === "asc") return "ascending";
    if (sorted === "desc") return "descending";

    return "none";
  };
</script>

{#snippet gridRow(item: TableItem, index: number)}
  <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the table and its rows -->
  <!-- biome-ignore lint/a11y/useFocusableInteractive: a read-only table row; its conversation link takes focus -->
  <div
    role="row"
    aria-rowindex={positionKnown ? index + 2 : undefined}
    class="relative flex transition-colors hover:bg-muted/40"
    style:height="{TABLE_ROW_HEIGHT}px"
    data-post-id={item.card.postId}
  >
    <TableRowCells {item} href={hrefFor(item.card.postId)} showPhase={phaseShown} />
  </div>
{/snippet}

<div
  bind:this={scroller}
  onscroll={(event) => (scrolled = event.currentTarget.scrollTop > 0)}
  class={cn("h-full min-h-0 overflow-auto overscroll-contain", TABLE_INSET)}
  style:scroll-padding-top="{TABLE_HEADER_HEIGHT}px"
  data-table-scroller=""
>
  <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the table and its rows -->
  <div
    role="table"
    aria-label={m.circle_chat_shell_nav_table()}
    aria-rowcount={total === null ? -1 : total + 1}
    class={cn("w-full text-[13px] leading-5", TABLE_MIN_WIDTH)}
  >
    <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the table and its rows -->
    <div
      role="rowgroup"
      class="sticky top-0 z-20 bg-background after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-gradient-to-b after:from-background after:to-transparent after:opacity-0 after:transition-opacity after:duration-200 after:ease-out data-[scrolled]:after:opacity-100"
      data-scrolled={scrolled ? "" : undefined}
    >
      <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the table and its rows -->
      <!-- biome-ignore lint/a11y/useFocusableInteractive: a read-only table row; its conversation link takes focus -->
      <div role="row" aria-rowindex={1} class="flex" style:height="{TABLE_HEADER_HEIGHT}px">
        {#each table.columns as id (id)}
          {@const column = table.table.getColumn(id)}
          {@const sorted = column?.getIsSorted() ?? false}
          <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the table and its rows -->
          <!-- biome-ignore lint/a11y/useFocusableInteractive: the sort button inside the header takes focus -->
          <div
            role="columnheader"
            aria-sort={ariaSort(sorted)}
            class={cn(TABLE_CELL, tableColumnClass(id), RIGHT_ALIGNED.has(id) && "justify-end")}
          >
            <button
              type="button"
              class={cn(
                "-mx-1.5 flex h-7 min-w-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                sorted ? "text-foreground" : "text-muted-foreground",
              )}
              onclick={column?.getToggleSortingHandler()}
            >
              <span class="truncate">{m.circle_chat_views_table_column({ column: id })}</span>
              {#if sorted}
                {@const Arrow = sorted === "desc" ? ArrowDown : ArrowUp}
                <Arrow class="size-3 shrink-0" aria-hidden="true" />
              {/if}
            </button>
          </div>
        {/each}
      </div>
    </div>

    <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the table and its rows -->
    <div role="rowgroup">
      {#if table.paged}
        <TablePagedRows
          bind:controller={list}
          {table}
          {getScrollElement}
          itemSize={TABLE_ROW_HEIGHT}
          viewportInsetTop={TABLE_HEADER_HEIGHT}
          tableRow={gridRow}
        />
      {:else}
        <TableFallbackRows
          items={table.fallbackItems}
          {getScrollElement}
          itemSize={TABLE_ROW_HEIGHT}
          scrollMargin={TABLE_HEADER_HEIGHT}
          tableRow={gridRow}
        />
      {/if}
    </div>
  </div>

  {#if table.capped}
    <p class="px-2.5 py-3 text-xs leading-4 text-muted-foreground">
      {m.circle_chat_views_table_capped({ count: CONVERSATION_TABLE_LIMIT_MAX })}
    </p>
  {/if}
</div>
