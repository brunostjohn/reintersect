<script module lang="ts">
  const RESTING_RUNWAY_PX = 800;
</script>

<script lang="ts">
  import type { CircleChatConversationRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { ConversationTable, TableStartRow } from "./conversationTable.svelte";
  import type { TableItem } from "./tableRows";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import {
    CONVERSATIONS_PAGE_SIZE,
    getCircleChatConversationsPageQuery,
    queries,
  } from "@reintersect/zero";
  import ViewLoadError from "$lib/components/circleChat/board/ViewLoadError.svelte";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";

  interface Props {
    table: ConversationTable;
    getScrollElement: () => HTMLElement | null;
    itemSize: number;
    viewportInsetTop?: number;
    controller?: ZeroVirtualListController<CircleChatConversationRow, TableStartRow>;
    tableRow: Snippet<[item: TableItem, index: number]>;
  }

  let {
    table,
    getScrollElement,
    itemSize,
    viewportInsetTop = 0,
    controller = $bindable(),
    tableRow,
  }: Props = $props();
</script>

<ZeroVirtualList
  bind:controller
  {getScrollElement}
  listContextParams={table.listContextParams}
  listDir={table.listDir}
  getSingleQuery={({ id }) => ({
    query: queries.circleChat.conversation({ teamId: table.teamId, postId: id }),
    options: { ttl: "1m" },
  })}
  toStartRow={table.toStartRow}
  getPageQuery={({ limit, start, dir, inclusive }) => ({
    query: getCircleChatConversationsPageQuery({ ...table.pageArgs, dir, limit, start, inclusive }),
    options: { ttl: "1m" },
  })}
  getRowKey={({ id }) => id}
  pageSize={CONVERSATIONS_PAGE_SIZE}
  {itemSize}
  overscan={Math.ceil(RESTING_RUNWAY_PX / itemSize)}
  {viewportInsetTop}
>
  {#snippet children(row, index)}
    {@render tableRow(table.itemFor(row), index)}
  {/snippet}

  {#snippet edgeIndicator()}
    <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
  {/snippet}

  {#snippet error(_error)}
    <ViewLoadError message={m.circle_chat_views_table_load_failed()} onretry={table.retry} />
  {/snippet}
</ZeroVirtualList>
