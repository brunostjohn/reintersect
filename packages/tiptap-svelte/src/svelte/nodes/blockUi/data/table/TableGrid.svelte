<script module lang="ts">
  import type { TableCellView } from "@reintersect/tiptap/isomorphic/blockUiView";

  const EMPTY_VIEW: TableCellView = { kind: "empty" };

  const RULE_CLASS = "border-[color:var(--thread-rule,hsl(var(--border)/0.6))]";

  const CELL_CLASS = "px-3 first:ps-1 last:pe-1";

  const ALIGN_CLASS = { start: "text-start", end: "text-end" } as const;
</script>

<script lang="ts">
  import type {
    TableColumn,
    TableRow,
    TableSort,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import ArrowUpDown from "@lucide/svelte/icons/arrow-up-down";
  import { m } from "@reintersect/copy/messages";
  import { cellText, columnAlign, rowCell } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import OverflowScroller from "#svelte/nodes/blockUi/data/OverflowScroller.svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import BlockUiTitleLink from "#svelte/nodes/blockUi/primitives/BlockUiTitleLink.svelte";
  import {
    BLOCK_UI_INSET_FOCUS_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { rowLinkTarget } from "./rowLink.ts";
  import TableCell from "./TableCell.svelte";
  import TableRowMenu from "./TableRowMenu.svelte";

  interface Props {
    columns: ReadonlyArray<TableColumn>;
    rows: ReadonlyArray<TableRow>;
    sort: TableSort | undefined;
    menus: boolean;
    labelledBy: string;
    onSort: (key: string) => void;
  }

  const { columns, rows, sort, menus, labelledBy, onSort }: Props = $props();

  const ariaSort = (column: TableColumn) => {
    if (!column.sortable) return undefined;
    if (sort?.key !== column.key) return "none";

    return sort.direction;
  };
</script>

<OverflowScroller {labelledBy} class="max-h-[30rem]">
  <table class="w-full border-separate border-spacing-0" aria-labelledby={labelledBy}>
    <thead>
      <tr>
        {#each columns as column (column.key)}
          {@const align = columnAlign(column)}
          <th
            scope="col"
            aria-sort={ariaSort(column)}
            class={cn(
              "sticky top-0 z-20 border-b bg-[var(--thread-surface,hsl(var(--background)))] py-2 align-bottom text-tone-neutral",
              BLOCK_UI_TYPE.caption,
              RULE_CLASS,
              CELL_CLASS,
              ALIGN_CLASS[align],
            )}
          >
            {#if column.sortable}
              {@const active = sort?.key === column.key}
              <button
                type="button"
                class={cn(
                  "group/sort -mx-1 inline-flex max-w-[12rem] items-center gap-1 rounded-md px-1 py-1 transition-colors hover:text-foreground",
                  BLOCK_UI_INSET_FOCUS_RING_CLASS,
                  align === "end" && "flex-row-reverse",
                  active && "text-foreground",
                )}
                aria-label={m.integration_blocks_data_table_sort({ column: column.label })}
                onclick={() => onSort(column.key)}
              >
                <BlockUiLabel labelRole="column" text={column.label} class="text-start" />
                {#if active && sort?.direction === "ascending"}
                  <ArrowUp class="size-3.5 shrink-0" aria-hidden="true" />
                {:else if active}
                  <ArrowDown class="size-3.5 shrink-0" aria-hidden="true" />
                {:else}
                  <ArrowUpDown
                    class="size-3.5 shrink-0 opacity-40 transition-opacity group-hover/sort:opacity-100"
                    aria-hidden="true"
                  />
                {/if}
              </button>
            {:else}
              <BlockUiLabel labelRole="column" text={column.label} class="max-w-[12rem]" />
            {/if}
          </th>
        {/each}
        {#if menus}
          <th
            scope="col"
            class={cn(
              "sticky top-0 z-20 w-9 border-b bg-[var(--thread-surface,hsl(var(--background)))]",
              RULE_CLASS,
            )}
          >
            <span class="sr-only">{m.integration_blocks_data_table_actions_column()}</span>
          </th>
        {/if}
      </tr>
    </thead>
    <tbody class={cn(BLOCK_UI_TYPE.body, "[&>tr:last-child>td]:border-b-0")}>
      {#each rows as row (row.key)}
        {@const views = Array.map(columns, (column) => ({ key: column.key, view: rowCell(row, column) }))}
        {@const name = cellText(views[0]?.view ?? EMPTY_VIEW)}
        {@const link = rowLinkTarget({ href: row.href, cells: views })}
        <tr class={cn(row.href !== undefined && "transition-colors hover:bg-foreground/[0.03]")}>
          {#each columns as column, index (column.key)}
            {@const view = views[index]?.view ?? EMPTY_VIEW}
            <td
              class={cn(
                "border-b py-2 align-top text-foreground",
                RULE_CLASS,
                CELL_CLASS,
                ALIGN_CLASS[columnAlign(column)],
                index === 0 && "font-medium",
                column.kind === "text" && "min-w-[8rem]",
              )}
            >
              {#if row.href !== undefined && link.kind === "cell" && link.key === column.key}
                <BlockUiTitleLink href={row.href} text={cellText(view)}>
                  <TableCell {view} {column} textRole="title" />
                </BlockUiTitleLink>
              {:else if row.href !== undefined && link.kind === "icon" && index === columns.length - 1}
                <div class="-my-0.5 flex min-w-0 items-start justify-between gap-2">
                  <div class="min-w-0 py-0.5"><TableCell {view} {column} /></div>
                  <BlockUiTitleLink href={row.href} />
                </div>
              {:else}
                <TableCell {view} {column} />
              {/if}
            </td>
          {/each}
          {#if menus}
            <td class={cn("w-9 border-b py-1 pe-1 ps-1 text-end align-top", RULE_CLASS)}>
              {#if row.menu !== undefined && row.menu.length > 0}
                <TableRowMenu rowKey={row.key} items={row.menu} {name} />
              {/if}
            </td>
          {/if}
        </tr>
      {/each}
    </tbody>
  </table>
</OverflowScroller>
