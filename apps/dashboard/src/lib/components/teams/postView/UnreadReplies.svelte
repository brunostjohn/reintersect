<script lang="ts">
  import type { floatingReplyPane } from "$lib/components/teams/postView/floatingReplyPane.svelte";
  import type { PostUnreadState } from "$lib/components/teams/postView/postUnreadState.svelte";
  import type { ConversationEvent, UnreadReplyRef } from "$lib/components/teams/postView/types";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import Reply from "@lucide/svelte/icons/reply";
  import { cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import { POST_FLOATING_SURFACE_CLASS } from "$lib/components/teams/postView/postFloatingSurface";
  import ActivityPill from "$lib/components/ui/ActivityPill.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  interface Props {
    pane: ReturnType<typeof floatingReplyPane>;
    unread: PostUnreadState;
    postId: string;
    teamId: string;
    controller:
      | ZeroVirtualListController<ConversationEvent, { id: string; sortPath: string }>
      | undefined;
    composerRef: HTMLDivElement | undefined;
    composing: boolean;
  }

  const { unread, postId, teamId, controller, composerRef, composing, pane }: Props = $props();

  const shell = useAppShellContext();
  let hidden = $state(false);
  let composerVisible = $state(false);
  const hasUnreadNavigation = $derived(
    unread.ready && unread.firstUnread !== undefined && unread.unreadDirection !== undefined,
  );
  const navigationHidden = $derived(hidden || (composerVisible && !hasUnreadNavigation));

  $effect(() => {
    const root = shell.mainContent;
    const composer = composerRef;
    composerVisible = false;
    if (!(root && composer)) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        composerVisible = entry?.isIntersecting ?? false;
      },
      { root },
    );
    observer.observe(composer);
    return () => observer.disconnect();
  });
  let replyRequested = $state(false);
  let replyNavigation = $state<number>();
  let notice = $state("");
  let threadAnchor = $state<string>();
  let neighbor = $state<{ sortPath: string; direction: "previous" | "next" }>();
  const listReady = $derived(
    controller !== undefined && (controller.loadedRows.length > 0 || controller.complete),
  );
  const isParent = (row: ConversationEvent) =>
    row.kind === "reply" && row.parentId === null && row.replyId !== null && row.reply != null;
  const nextPreload = $derived.by(() => {
    if (
      !(listReady && controller) ||
      controller.navigationPending ||
      controller.provenEnd ||
      composing ||
      replyRequested
    )
      return undefined;
    const rows = controller.loadedRows;
    const anchor = threadAnchor ?? controller.viewportRows?.center.sortPath;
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
  const busy = $derived(
    neighbor !== undefined || controller?.navigationPending === true || replyRequested,
  );

  $effect(() => {
    if (composing) {
      hidden = true;
      return;
    }
    const timeout = setTimeout(() => {
      hidden = false;
    }, 120);
    return () => clearTimeout(timeout);
  });

  $effect(() => {
    if (!neighbor || parent.stale || !parent.complete) return;
    const row = parent.current;
    untrack(() => {
      if (row?.replyId) {
        threadAnchor = row.sortPath;
        controller?.navigateToKey(row.replyId, { id: row.id, sortPath: row.sortPath });
      } else if (neighbor?.direction === "previous") {
        threadAnchor = "";
        shell.mainContent?.scrollTo({
          top: 0,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
      } else {
        threadAnchor = undefined;
        controller?.navigateToEnd();
      }
      neighbor = undefined;
    });
  });

  $effect(() => {
    if (replyRequested && !controller?.navigationPending && !controller?.provenEnd)
      replyRequested = false;
  });

  $effect(() => {
    if (!(replyRequested && controller?.provenEnd && composerRef)) return;
    const editor = composerRef.querySelector<HTMLElement>('[contenteditable="true"]');
    if (!editor) return;
    replyRequested = false;
    editor.focus({ preventScroll: true });
    composerRef.scrollIntoView({ block: "end", behavior: "auto" });
  });

  $effect(() => {
    if (!neighbor) return;
    const cancel = () => {
      neighbor = undefined;
    };
    const fail = () => {
      notice = "Could not load that thread. Try again.";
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
    untrack(() => {
      neighbor = undefined;
      threadAnchor = undefined;
      if (interaction !== replyNavigation) replyRequested = false;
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
    controller?.navigateToKey(ref.replyId, { id: ref.eventId, sortPath: ref.sortPath });
  };

  const jumpThread = (direction: "previous" | "next") => {
    if (!(listReady && controller)) return;
    const viewport = controller.viewportRows;
    const before = controller.viewportPosition === "before";
    const after = controller.viewportPosition === "after";
    if (!viewport && threadAnchor === undefined && !before && !after) return;
    notice = "";
    analytics.capture("post_navigation_requested", { post_id: postId, destination: direction });
    const sortPath = threadAnchor ?? viewport?.center.sortPath ?? (before ? "" : "\uffff");
    const rows = controller?.loadedRows ?? [];
    const anchorIndex = rows.findIndex((row) => row.sortPath === sortPath);
    const loadedParent =
      direction === "previous"
        ? rows.slice(0, anchorIndex).findLast(isParent)
        : rows.slice(anchorIndex + 1).find(isParent);

    if (
      (anchorIndex !== -1 || (before && direction === "next" && controller.provenStart)) &&
      loadedParent?.replyId
    ) {
      threadAnchor = loadedParent.sortPath;
      controller?.navigateToKey(loadedParent.replyId, {
        id: loadedParent.id,
        sortPath: loadedParent.sortPath,
      });
      return;
    }
    if (direction === "next" && anchorIndex !== -1 && nextPreload !== undefined) {
      neighbor = { sortPath: nextPreload, direction };
      return;
    }
    neighbor = { sortPath, direction };
  };

  const replyToPost = () => {
    notice = "";
    threadAnchor = undefined;
    analytics.capture("post_navigation_requested", { post_id: postId, destination: "reply" });
    replyRequested = true;
    replyNavigation = (controller?.navigationInteraction ?? 0) + 1;
    controller?.navigateToEnd();
  };

  const iconClass =
    "pointer-events-auto relative inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors [@media(hover:hover)]:hover:bg-muted [@media(hover:hover)]:hover:text-foreground active:bg-muted [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";
</script>

{#if pane.bounds && controller && listReady}
  {@const bounds = pane.bounds}
  <nav
    aria-label="Post navigation"
    data-testid="post-unread-navigation"
    class="pointer-events-none fixed z-30 flex justify-center"
    aria-hidden={navigationHidden}
    style:left="{bounds.left}px"
    style:width="{bounds.width}px"
    style:top="{bounds.bottom - 68}px"
    inert={navigationHidden}
  >
    <div
      class={cn(POST_FLOATING_SURFACE_CLASS, "pointer-events-auto flex items-center gap-1 p-1 [&>button]:h-10 [&>button]:text-sm transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none")}
      class:opacity-0={navigationHidden}
      class:translate-y-2={navigationHidden}
    >
      <button
        type="button"
        class={iconClass}
        aria-label="Previous thread"
        title="Previous thread"
        disabled={busy || (controller.viewportPosition === null && threadAnchor === undefined)}
        onclick={() => jumpThread("previous")}
      >
        <ChevronUp class="size-4" />
      </button>
      <button
        type="button"
        class={iconClass}
        aria-label="Next thread"
        title="Next thread"
        disabled={busy || (controller.viewportPosition === null && threadAnchor === undefined)}
        onclick={() => jumpThread("next")}
      >
        <ChevronDown class="size-4" />
      </button>
      {#if unread.ready && unread.firstUnread && unread.unreadDirection}
        <span class="mx-0.5 h-4 w-px bg-border" aria-hidden="true"></span>
        {@const ref = unread.firstUnread}
        <ActivityPill
          inline
          direction={unread.unreadDirection}
          label={`${unread.totalUnread} unread, jump to first unread reply`}
          {busy}
          onclick={() => jump(ref)}
        >
          {unread.totalUnread}
          unread
        </ActivityPill>
      {/if}
      <span class="mx-0.5 h-4 w-px bg-border" aria-hidden="true"></span>
      <button
        type="button"
        class={iconClass}
        aria-label="Reply to post"
        title="Reply to post"
        disabled={busy}
        onclick={replyToPost}
      >
        <Reply class="size-4" />
      </button>
    </div>
  </nav>
{/if}
<span class="sr-only" data-testid="post-unread-count">
  {#if unread.ready}
    {unread.totalUnread > 0 ? `${unread.totalUnread} unread` : "All replies read"}
  {/if}
</span>
<span
  role="status"
  class="pointer-events-none fixed z-30 -translate-x-1/2 rounded bg-popover px-2 py-1 text-xs text-foreground empty:hidden"
  class:sr-only={!(notice || controller?.navigationFailed)}
  style:left="{(pane.bounds?.left ?? 0) + (pane.bounds?.width ?? 0) / 2}px"
  style:top="{(pane.bounds?.bottom ?? 0) - 100}px"
  >{controller?.navigationFailed ? "Could not load that reply. Try again." : notice}</span
>
