<script module lang="ts">
  const ESTIMATED_ROW_HEIGHT = 76;
</script>

<script lang="ts">
  import type { CircleChatConversationRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { ConversationTable, TableStartRow } from "./conversationTable.svelte";
  import type { TableItem } from "./tableRows";
  import { m } from "@reintersect/copy/messages";
  import { CONVERSATION_TABLE_LIMIT_MAX } from "./conversationTable.svelte";
  import TableFallbackRows from "./TableFallbackRows.svelte";
  import TableListRow from "./TableListRow.svelte";
  import TablePagedRows from "./TablePagedRows.svelte";

  interface Props {
    table: ConversationTable;
    hrefFor: (postId: string) => string;
  }

  const { table, hrefFor }: Props = $props();

  let scroller = $state<HTMLDivElement | null>(null);
  let list = $state.raw<ZeroVirtualListController<CircleChatConversationRow, TableStartRow>>();

  const getScrollElement = () => scroller;
  const pagedTotal = $derived(list?.provenStart && list.provenEnd ? list.loadedRows.length : null);
  const total = $derived(table.paged ? pagedTotal : table.total);
  const positionKnown = $derived(!table.paged || (list?.provenStart ?? false));
</script>

{#snippet listRow(item: TableItem, index: number)}
  <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
  <div
    role="listitem"
    aria-setsize={total ?? -1}
    aria-posinset={positionKnown ? index + 1 : undefined}
    data-post-id={item.card.postId}
  >
    <TableListRow {item} href={hrefFor(item.card.postId)} />
  </div>
{/snippet}

<div
  bind:this={scroller}
  class="h-full min-h-0 overflow-y-auto overscroll-contain"
  data-table-list=""
>
  <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
  <div role="list" aria-label={m.circle_chat_shell_nav_table()} class="mx-3">
    {#if table.paged}
      <TablePagedRows
        bind:controller={list}
        {table}
        {getScrollElement}
        itemSize={ESTIMATED_ROW_HEIGHT}
        tableRow={listRow}
      />
    {:else}
      <TableFallbackRows
        items={table.fallbackItems}
        {getScrollElement}
        itemSize={ESTIMATED_ROW_HEIGHT}
        tableRow={listRow}
      />
    {/if}
  </div>

  {#if table.capped}
    <p class="mx-3 px-2.5 py-3 text-xs leading-4 text-muted-foreground">
      {m.circle_chat_views_table_capped({ count: CONVERSATION_TABLE_LIMIT_MAX })}
    </p>
  {/if}
</div>
