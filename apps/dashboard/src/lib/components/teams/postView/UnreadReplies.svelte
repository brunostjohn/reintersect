<script lang="ts">
  import type { PostUnreadState } from "$lib/components/teams/postView/postUnreadState.svelte";
  import type { ConversationEvent, UnreadReplyRef } from "$lib/components/teams/postView/types";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import { POST_FLOATING_SURFACE_CLASS } from "$lib/components/teams/postView/postFloatingSurface";
  import ActivityPill from "$lib/components/ui/ActivityPill.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    unread: PostUnreadState;
    postId: string;
    teamId: string;
    controller:
      | ZeroVirtualListController<ConversationEvent, { id: string; sortPath: string }>
      | undefined;
    onViewSentReply?: () => void;
  }

  const { unread, postId, teamId, controller, onViewSentReply }: Props = $props();

  let notice = $state("");
  let threadAnchor = $state<string>();
  let ownedNavigation = $state<number>();
  let neighbor = $state<{ sortPath: string; direction: "previous" | "next" }>();
  const following = $derived(controller?.followingKey != null);
  const listReady = $derived(
    controller !== undefined && (controller.loadedRows.length > 0 || controller.complete),
  );
  const isRootReply = (row: ConversationEvent) => row.kind === "reply" && row.parentId === null;
  const isParent = (row: ConversationEvent) =>
    isRootReply(row) && row.replyId !== null && row.reply != null;
  const navigationAnchor = $derived(
    controller?.loadedRows.find((row) => (row.replyId ?? row.id) === controller?.navigationKey)
      ?.sortPath,
  );
  const nextPreload = $derived.by(() => {
    if (!(listReady && controller) || controller.navigationPending || controller.provenEnd)
      return undefined;
    const rows = controller.loadedRows;
    const anchor = threadAnchor ?? navigationAnchor ?? controller.viewportRows?.center.sortPath;
    const index = rows.findIndex((row) => row.sortPath === anchor);
    if (index === -1 || rows.slice(index + 1).some(isParent)) return undefined;
    return rows.at(-1)?.sortPath;
  });
  const parent = useZeroQuery(
    () => {
      if (neighbor) return queries.events.parentReplyNeighbor({ postId, teamId, ...neighbor });
      if (nextPreload === undefined) return undefined;
      return queries.events.parentReplyNeighbor({
        postId,
        teamId,
        sortPath: nextPreload,
        direction: "next",
      });
    },
    { ttl: "none" },
  );
  const busy = $derived(neighbor !== undefined || controller?.navigationPending === true);
  const unreadTarget = $derived(
    unread.ready && unread.unreadDirection ? unread.firstUnread : undefined,
  );

  const reachEdge = (direction: "previous" | "next") => {
    ownedNavigation = (controller?.navigationInteraction ?? 0) + 1;
    if (direction === "previous") {
      threadAnchor = "";
      controller?.scrollToStart();
    } else {
      threadAnchor = undefined;
      controller?.navigateToEnd();
    }
  };

  $effect(() => {
    if (!neighbor || parent.stale || !parent.complete) return;
    const request = neighbor;
    const row = parent.current;
    const dispatch = { cancelled: false };
    queueMicrotask(() => {
      if (dispatch.cancelled || neighbor !== request) return;

      neighbor = undefined;
      if (!row?.replyId) {
        reachEdge(request.direction);
        return;
      }
      ownedNavigation = (controller?.navigationInteraction ?? 0) + 1;
      threadAnchor = row.sortPath;
      controller?.navigateToKey(row.replyId, { id: row.id, sortPath: row.sortPath });
    });
    return () => {
      dispatch.cancelled = true;
    };
  });

  $effect(() => {
    if (!neighbor) return;
    const cancel = () => {
      neighbor = undefined;
    };
    const fail = () => {
      notice = m.circles_unread_thread_load_failed();
      cancel();
    };

    if (!parent.stale && parent.details?.type === "error") {
      fail();
      return;
    }
    const timeout = setTimeout(fail, 10_000);
    return () => {
      clearTimeout(timeout);
    };
  });

  $effect(() => {
    const interaction = controller?.navigationInteraction;
    const followActive = following;
    untrack(() => {
      if (interaction === ownedNavigation && !followActive) return;
      neighbor = undefined;
      threadAnchor = undefined;
    });
  });

  const jump = (ref: UnreadReplyRef) => {
    notice = "";
    threadAnchor = ref.sortPath;
    analytics.capture("unread_reply_navigation_requested", {
      post_id: postId,
      reply_id: ref.replyId,
      direction: "first",
      unread_count: unread.totalUnread,
    });
    ownedNavigation = (controller?.navigationInteraction ?? 0) + 1;
    controller?.navigateToKey(ref.replyId, { id: ref.eventId, sortPath: ref.sortPath });
  };

  const loadedNeighbor = (direction: "previous" | "next", anchorIndex: number) => {
    const rows = controller?.loadedRows ?? [];
    const previous = direction === "previous";
    const beyond = previous ? rows.slice(0, anchorIndex) : rows.slice(anchorIndex + 1);
    const edgeProven = previous ? controller?.provenStart : controller?.provenEnd;
    return {
      parent: previous ? beyond.findLast(isParent) : beyond.find(isParent),
      atProvenEdge: anchorIndex !== -1 && edgeProven === true && !beyond.some(isRootReply),
    };
  };

  const jumpThread = (direction: "previous" | "next") => {
    if (!(listReady && controller)) return;
    const viewport = controller.viewportRows;
    const before = controller.viewportPosition === "before";
    const after = controller.viewportPosition === "after";
    if (
      !viewport &&
      threadAnchor === undefined &&
      navigationAnchor === undefined &&
      !before &&
      !after
    )
      return;
    notice = "";
    analytics.capture("post_navigation_requested", { post_id: postId, destination: direction });
    const sortPath =
      threadAnchor ?? navigationAnchor ?? viewport?.center.sortPath ?? (before ? "" : "\uffff");
    const anchorIndex = controller.loadedRows.findIndex((row) => row.sortPath === sortPath);
    const { parent: loadedParent, atProvenEdge } = loadedNeighbor(direction, anchorIndex);

    if (
      (anchorIndex !== -1 || (before && direction === "next" && controller.provenStart)) &&
      loadedParent?.replyId
    ) {
      threadAnchor = loadedParent.sortPath;
      ownedNavigation = controller.navigationInteraction + 1;
      controller?.navigateToKey(loadedParent.replyId, {
        id: loadedParent.id,
        sortPath: loadedParent.sortPath,
      });
      return;
    }
    if (atProvenEdge) {
      reachEdge(direction);
      return;
    }
    if (direction === "next" && anchorIndex !== -1 && nextPreload !== undefined) {
      neighbor = { sortPath: nextPreload, direction };
      return;
    }
    neighbor = { sortPath, direction };
  };

  const iconClass =
    "thread-navigation-button pointer-events-auto relative inline-flex size-6 before:absolute before:-inset-2.5 @md:before:hidden @md:size-7 items-center justify-center rounded-full text-muted-foreground transition-colors [@media(hover:hover)]:hover:bg-muted [@media(hover:hover)]:hover:text-foreground active:bg-muted [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";
</script>

{#if controller && listReady}
  <nav
    aria-label={m.circles_unread_navigation_label()}
    data-testid="post-unread-navigation"
    class="relative shrink-0"
  >
    <div
      class={cn(POST_FLOATING_SURFACE_CLASS, "navigation-controls pointer-events-auto flex items-center gap-1 p-1 [&>button]:text-sm @md:[&>button]:text-xs transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none")}
    >
      <button
        type="button"
        class={cn(iconClass, "hidden @md:inline-flex")}
        aria-label={m.circles_unread_previous_thread()}
        title={m.circles_unread_previous_thread()}
        disabled={busy || (controller.viewportPosition === null && threadAnchor === undefined && navigationAnchor === undefined)}
        onclick={() => jumpThread("previous")}
      >
        <ChevronUp class="size-4" />
      </button>
      <button
        type="button"
        class={cn(iconClass, unreadTarget || onViewSentReply ? "hidden @md:inline-flex" : "-m-1 size-10 before:-inset-2 @md:m-0 @md:size-7")}
        aria-label={m.circles_unread_next_thread()}
        title={m.circles_unread_next_thread()}
        disabled={busy || (controller.viewportPosition === null && threadAnchor === undefined && navigationAnchor === undefined)}
        onclick={() => jumpThread("next")}
      >
        <ChevronDown class="size-4" />
      </button>
      {#if (unreadTarget && unread.unreadDirection) || onViewSentReply}
        <div
          class="flex items-center gap-1 [&>button]:h-8 [&>button]:gap-1 [&>button]:px-2 [&>button]:before:-inset-y-2.5 @md:[&>button]:px-2.5 @md:[&>button]:h-7 @md:[&>button]:before:-inset-y-2"
        >
          {#if unreadTarget && unread.unreadDirection}
            {@const ref = unreadTarget}
            <ActivityPill
              inline
              direction={unread.unreadDirection}
              label={m.circles_unread_jump_label({ count: unread.totalUnread })}
              {busy}
              onclick={() => jump(ref)}
            >
              {unread.totalUnread}
              <span class="hidden @md:inline">{m.circles_unread_pill_label()}</span>
            </ActivityPill>
          {/if}
          {#if onViewSentReply}
            <button
              type="button"
              class="pointer-events-auto relative inline-flex h-8 shrink-0 items-center justify-center rounded-full px-2 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)]:hover:bg-muted active:bg-muted before:absolute before:-inset-y-2.5 before:inset-x-0 [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-40 motion-reduce:transition-none @md:h-7 @md:before:-inset-y-2"
              aria-label={m.circles_view_reply()}
              aria-busy={busy}
              disabled={busy}
              onclick={onViewSentReply}
            >
              {#if busy}
                <LoaderCircle
                  class="size-3 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              {:else}
                {m.circles_view_reply()}
              {/if}
            </button>
          {/if}
        </div>
      {/if}
    </div>
  </nav>
{/if}
<span class="sr-only" data-testid="post-unread-count">
  {#if unread.ready}
    {unread.totalUnread > 0
      ? m.circles_unread_count({ count: unread.totalUnread })
      : m.circles_unread_all_read()}
  {/if}
</span>
<span
  role="status"
  class="absolute bottom-full left-2 mb-2 rounded bg-popover px-2 py-1 text-xs text-foreground empty:hidden"
  >{controller?.navigationFailed ? m.circles_unread_reply_load_failed() : notice}</span
>

<style>
  @media (pointer: coarse) {
    @container (min-width: 28rem) {
      .navigation-controls {
        gap: 1rem;
      }
      .navigation-controls :global(.thread-navigation-button)::before {
        display: block;
        inset: -8px;
      }
    }
  }
</style>
