<script lang="ts">
  import type { ConversationTable } from "./conversationTable.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import ConversationsFilterBar from "$lib/components/circleChat/conversations/ConversationsFilterBar.svelte";
  import { NO_CONVERSATIONS_FILTERS } from "$lib/components/circleChat/conversations/conversationsFilters";
  import TableSortMenu from "./TableSortMenu.svelte";

  interface Props {
    table: ConversationTable;
    phone: boolean;
  }

  const { table, phone }: Props = $props();
</script>

<div
  class={[
    "flex shrink-0 items-center gap-2 px-4 py-2.5 max-md:px-3",
    phone ? "flex-nowrap" : "flex-wrap",
  ]}
  data-table-toolbar=""
>
  <div class={["min-w-0 flex-1", !phone && "basis-72"]}>
    <ConversationsFilterBar
      filters={table.filters}
      statuses={table.statuses}
      circleSlug={table.circleSlug}
      onchange={table.setFilters}
    />
  </div>

  {#if table.filtered && !phone}
    <Button
      variant="ghost"
      size="sm"
      class="h-8 shrink-0 rounded-md px-2.5 text-[13px] font-normal text-muted-foreground"
      onclick={() => table.setFilters(NO_CONVERSATIONS_FILTERS)}
    >
      {m.circle_chat_views_conversations_clear_filters()}
    </Button>
  {/if}

  {#if phone}
    <TableSortMenu table={table.table} class="shrink-0" />
  {/if}
</div>
