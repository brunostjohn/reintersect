<script lang="ts">
  import type { BoardItem, BoardStatusSource } from "./boardColumns";
  import { m } from "@reintersect/copy/messages";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { pendingLineDeadline } from "$lib/components/circleChat/linePending";
  import { paneHref } from "$lib/components/circleChat/pane/paneUrls";
  import CircleViewPlaceholder from "$lib/components/circleChat/shell/CircleViewPlaceholder.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { ExpiryClock } from "$lib/presence/customStatus.svelte";
  import BoardCard from "./BoardCard.svelte";
  import BoardLanes from "./BoardLanes.svelte";
  import BoardListMenu from "./BoardListMenu.svelte";
  import BoardPhone from "./BoardPhone.svelte";
  import BoardSkeleton from "./BoardSkeleton.svelte";
  import { boardGroups, boardItem, boardStatuses } from "./boardColumns";
  import { useBoardInteractions } from "./boardInteractions.svelte";
  import ViewLoadError from "./ViewLoadError.svelte";

  interface Props {
    teamId: string;
    teamSlug: string;
    now?: number;
    items?: ReadonlyArray<BoardItem>;
    statuses?: ReadonlyArray<BoardStatusSource>;
  }

  const { teamId, teamSlug, now, items, statuses }: Props = $props();

  const auth = useAuthContext();
  const circleWritable = useCircleWritable();
  const isPhone = new IsPhone();
  provideFacehashDetail("light");

  const boardQuery = useZeroQuery(() =>
    items === undefined ? queries.circleChat.board({ teamId }) : undefined,
  );
  const statusesQuery = useZeroQuery(() =>
    statuses === undefined ? queries.circleChat.statuses({ teamId }) : undefined,
  );
  const rows = $derived(boardQuery.stale ? [] : (boardQuery.current ?? []));
  const statusRows = $derived(
    statuses ?? (statusesQuery.stale ? [] : (statusesQuery.current ?? [])),
  );

  const lineClock = new ExpiryClock(() => Array.map(rows, pendingLineDeadline));
  const context = $derived({ viewerId: auth.memberId, teamSlug, now: now ?? lineClock.now });
  const groups = $derived(
    boardGroups({
      items: items ?? Array.map(rows, (row) => boardItem(row, context)),
      includeQuiet: items !== undefined,
      statuses: boardStatuses(rows, statusRows),
    }),
  );
  const loadState = $derived.by(() => {
    if (items !== undefined) return items.length > 0 ? "ready" : "empty";
    if (rows.length > 0) return "ready";
    if (boardQuery.error) return "error";

    return boardQuery.complete && !boardQuery.stale ? "empty" : "loading";
  });

  const board = useBoardInteractions({
    teamId: () => teamId,
    groups: () => groups,
    draggable: () => circleWritable.current && !isPhone.current,
  });

  const hrefFor = (postId: string) =>
    paneHref({ url: page.url, teamSlug, postId, canonical: false });

  const openCard = (postId: string) => {
    void goto(hrefFor(postId), { keepFocus: true, noScroll: true });
  };
</script>

{#snippet card(item: BoardItem)}
  <BoardCard {item} href={hrefFor(item.card.postId)} />
{/snippet}

<section
  aria-label={m.circle_chat_shell_nav_board()}
  class={["relative h-full min-h-0", board.dragging && "select-none"]}
  data-circle-chat-view="board"
  data-load-state={loadState}
  {@attach board.surface}
>
  {#if loadState === "ready"}
    <BoardListMenu {groups} writable={circleWritable.current} onopen={openCard} onmove={board.move}>
      {#snippet children(menuProps)}
        <div {...menuProps} class="h-full min-h-0">
          {#if isPhone.current}
            <BoardPhone {groups} {card} />
          {:else}
            <BoardLanes {groups} {board} {card} />
          {/if}
        </div>
      {/snippet}
    </BoardListMenu>
  {:else if loadState === "error"}
    <ViewLoadError
      message={m.circle_chat_views_board_load_failed()}
      onretry={() => boardQuery.refetch()}
    />
  {:else if loadState === "empty"}
    <CircleViewPlaceholder view="board" />
  {:else}
    <BoardSkeleton phone={isPhone.current} />
  {/if}

  {#if board.dragging}
    <div
      aria-hidden="true"
      class="absolute inset-0 z-20 cursor-grabbing"
      data-board-drag-cover=""
      onwheel={board.wheel}
    ></div>
  {/if}
</section>
