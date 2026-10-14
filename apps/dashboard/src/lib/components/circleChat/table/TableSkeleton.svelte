<script module lang="ts">
  const DESKTOP_ROWS = 10;

  const PHONE_ROWS = 7;

  const TITLE_WIDTHS = ["w-56", "w-40", "w-64", "w-48", "w-36"] as const;
</script>

<script lang="ts">
  import type { TableColumnId } from "./tableSort";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";
  import {
    TABLE_CELL,
    TABLE_HEADER_HEIGHT,
    TABLE_INSET,
    TABLE_MIN_WIDTH,
    TABLE_ROW_HEIGHT,
    tableColumnClass,
  } from "./tableLayout";

  interface Props {
    columns: ReadonlyArray<TableColumnId>;
    phone?: boolean;
  }

  const { columns, phone = false }: Props = $props();

  const rows = $derived(
    Array.from({ length: phone ? PHONE_ROWS : DESKTOP_ROWS }, (_, index) => index),
  );
  const phaseShown = $derived(columns.includes("phase"));
</script>

<div
  role="status"
  aria-busy="true"
  aria-label={m.circle_chat_views_table_loading()}
  class="h-full min-h-0 overflow-hidden"
  data-table-skeleton=""
>
  {#if phone}
    <div class="flex flex-col px-3">
      {#each rows as index (index)}
        <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-2.5 py-2.5">
          <span class="flex h-5 min-w-0 items-center">
            <Skeleton class={cn("h-3.5 max-w-full", TITLE_WIDTHS[index % TITLE_WIDTHS.length])} />
          </span>
          <span class="flex h-5 items-center justify-self-end">
            <Skeleton class="h-3 w-20" />
          </span>
          <span class="flex h-4 min-w-0 items-center">
            <Skeleton class="h-3 w-44 max-w-full" />
          </span>
          <span class="flex h-4 items-center gap-2 justify-self-end">
            <Skeleton class="size-4 rounded-full" />
            <Skeleton class="h-3 w-6" />
          </span>
        </div>
      {/each}
    </div>
  {:else}
    <div class={TABLE_INSET}>
      <div class={TABLE_MIN_WIDTH}>
        <div class="flex items-center" style:height="{TABLE_HEADER_HEIGHT}px">
          {#each columns as id (id)}
            <div class={cn(TABLE_CELL, tableColumnClass(id))}>
              <Skeleton class="h-3 w-14" />
            </div>
          {/each}
        </div>
        {#each rows as index (index)}
          <div class="flex items-center" style:height="{TABLE_ROW_HEIGHT}px">
            <div class={cn(TABLE_CELL, tableColumnClass("title"))}>
              <Skeleton class={cn("h-3.5", TITLE_WIDTHS[index % TITLE_WIDTHS.length])} />
            </div>
            <div class={cn(TABLE_CELL, tableColumnClass("status"))}>
              <Skeleton class="h-3.5 w-20" />
            </div>
            {#if phaseShown}
              <div class={cn(TABLE_CELL, tableColumnClass("phase"))}>
                <Skeleton class="h-3.5 w-16" />
              </div>
            {/if}
            <div class={cn(TABLE_CELL, tableColumnClass("waitingOn"))}>
              <Skeleton class="h-3.5 w-14" />
            </div>
            <div class={cn(TABLE_CELL, tableColumnClass("people"), "justify-end")}>
              <Skeleton class="size-4 rounded-full" />
            </div>
            <div class={cn(TABLE_CELL, tableColumnClass("messages"), "justify-end")}>
              <Skeleton class="h-3.5 w-6" />
            </div>
            <div class={cn(TABLE_CELL, tableColumnClass("lastActivity"))}>
              <Skeleton class="h-3 w-8" />
            </div>
            <div class={cn(TABLE_CELL, tableColumnClass("decision"))}></div>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
