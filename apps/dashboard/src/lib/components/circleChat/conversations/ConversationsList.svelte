<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { BoardItem } from "$lib/components/circleChat/board/boardColumns";
  import type { ConversationsDisplay } from "./conversationsFilters";
  import { m } from "@reintersect/copy/messages";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { Array, Option } from "effect";
  import ConversationListMenu from "./ConversationListMenu.svelte";
  import ConversationRow from "./ConversationRow.svelte";

  interface Props {
    display?: ConversationsDisplay;
    teamId: string;
    teamSlug: string;
    items: ReadonlyArray<BoardItem>;
    selectedId: string | undefined;
    hrefFor: (postId: string) => string;
    onopen: (postId: string) => void;
  }

  const {
    display = "list",
    teamId,
    teamSlug,
    items,
    selectedId,
    hrefFor,
    onopen,
  }: Props = $props();

  provideFacehashDetail("light");

  let scroller = $state<HTMLDivElement>();

  const indexByKey = $derived(new Map(items.map(({ card }, index) => [card.postId, index])));
  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = items;

    if (element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: () => 80,
      getItemKey: (index: number) => current[index]?.card.postId ?? index,
      overscan: 12,
    };
  });

  const rows = $derived(
    Array.filterMap(virtualizer.items, (virtual) =>
      Option.map(Array.get(items, virtual.index), (item) => ({ virtual, item })),
    ),
  );
  const measured = new Map<string, Attachment<HTMLLIElement>>();

  const measureFor = (key: string) => {
    const cached = measured.get(key);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexByKey.get(key) ?? -1);

    measured.set(key, attachment);

    return attachment;
  };

  $effect(() => {
    for (const key of measured.keys()) {
      if (!indexByKey.has(key)) measured.delete(key);
    }
  });
</script>

<div class="@container/conversation-row flex h-full min-h-0 flex-col">
  {#if display === "table"}
    <div
      class="hidden shrink-0 overflow-y-hidden [scrollbar-gutter:stable] border-b border-border/60 px-3 text-xs text-muted-foreground @[46rem]/conversation-row:block"
      aria-hidden="true"
      data-conversations-table-header=""
    >
      <div
        class="grid h-9 grid-cols-[minmax(0,1fr)_8rem_8rem_4.5rem_6rem_2rem] items-center gap-x-3 pl-3 pr-1"
      >
        {#each ["title", "status", "waitingOn", "people", "lastActivity"] as column (column)}
          <span
            class="whitespace-nowrap"
            class:text-center={column === "people"}
            class:text-end={column === "lastActivity"}
            >{m.circle_chat_views_table_column({ column })}</span
          >
        {/each}
        <span></span>
      </div>
    </div>
  {/if}
  <div
    bind:this={scroller}
    class="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
    data-conversations-scroll=""
  >
    <ConversationListMenu {teamId} {teamSlug}>
      {#snippet children(menuProps)}
        <div {...menuProps}>
          <ul
            class="relative"
            style:height="{virtualizer.totalSize}px"
            aria-label={m.circle_chat_views_conversations_list_label()}
          >
            {#each rows as { virtual, item } (item.card.postId)}
              <li
                class="absolute inset-x-0"
                style:top="{virtual.start}px"
                aria-setsize={items.length}
                aria-posinset={virtual.index + 1}
                {@attach measureFor(item.card.postId)}
              >
                <ConversationRow
                  card={item.card}
                  {display}
                  hasDecision={item.hasDecision}
                  href={hrefFor(item.card.postId)}
                  selected={item.card.postId === selectedId}
                  {onopen}
                />
              </li>
            {/each}
          </ul>
        </div>
      {/snippet}
    </ConversationListMenu>
  </div>
</div>
