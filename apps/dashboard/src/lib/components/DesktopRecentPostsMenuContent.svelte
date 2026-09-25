<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";

  interface RecentPostMenuItem {
    group: string;
    postId: string;
    teamEmoji: string;
    teamSlug: string;
    time: string | undefined;
    title: string;
  }

  const SKELETON_ROWS = [0, 1, 2];

  const getTitle = (title: unknown) => {
    try {
      return (
        contentToPlainText(title as JSONContent, "title").trim() || m.common_labels_untitled_post()
      );
    } catch {
      return m.common_labels_untitled_post();
    }
  };
</script>

<script lang="ts">
  import Clock3 from "@lucide/svelte/icons/clock-3";
  import { Button, cn, Dropdown, mergeProps, Skeleton, Tooltip } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    getRecentPostGroupLabel,
    getRecentPostId,
    getRecentPostTime,
    RecentPostHistoryStore,
  } from "$lib/stores/recentPostHistory.svelte";

  interface Props {
    workspaceMemberId: string;
  }

  const { workspaceMemberId }: Props = $props();

  const history = new RecentPostHistoryStore(untrack(() => workspaceMemberId));
  const visits = $derived(history.visits);
  const queriedPostIds = $derived(visits.map(({ postId }) => postId).toSorted());
  let menuOpen = $state(false);
  let triggerFocused = $state(false);
  let triggerHovered = $state(false);
  let now = $state(Date.now());
  const shouldMaterialize = $derived(menuOpen || triggerFocused || triggerHovered);
  const recentPosts = useZeroQuery(() =>
    shouldMaterialize && queriedPostIds.length > 0
      ? queries.posts.recent({ postIds: queriedPostIds })
      : undefined,
  );
  const currentPostId = $derived(getRecentPostId(page.url.pathname));

  afterNavigate(({ from, to }) => {
    const fromPathname = from?.url?.pathname;
    if (!to || to.url.pathname === fromPathname) return;

    const postId = getRecentPostId(to.url.pathname);
    if (postId) history.record(postId);
  });

  beforeNavigate(({ from }) => {
    const fromPathname = from?.url?.pathname;
    if (!fromPathname) return;

    const postId = getRecentPostId(fromPathname);
    if (postId) history.record(postId);
  });

  $effect(() => {
    if (!menuOpen) return;

    const interval = window.setInterval(() => {
      now = Date.now();
    }, 60_000);

    return () => window.clearInterval(interval);
  });

  const handleMenuOpenChange = (open: boolean) => {
    menuOpen = open;
    if (open) now = Date.now();
  };

  const menuItems = $derived.by(() => {
    const postsById = new Map((recentPosts.current ?? []).map((post) => [post.id, post]));

    return visits.flatMap<RecentPostMenuItem>((visit) => {
      const post = postsById.get(visit.postId);
      if (!post?.team || post.id === currentPostId) return [];

      return [
        {
          group: getRecentPostGroupLabel(visit.visitedAt, now),
          postId: post.id,
          teamEmoji: post.team.emoji,
          teamSlug: post.team.slug,
          time: getRecentPostTime(visit.visitedAt, now),
          title: getTitle(post.title),
        },
      ];
    });
  });

  const openPost = (item: RecentPostMenuItem) => {
    void goto(resolve(`/circles/${item.teamSlug}/conversation/${item.postId}`));
  };
</script>

<Dropdown.Root open={menuOpen} onOpenChange={handleMenuOpenChange}>
  <Dropdown.Trigger>
    {#snippet child({ props: dropdownProps })}
      <Tooltip.Root delayDuration={500} disabled={menuOpen}>
        <Tooltip.Trigger>
          {#snippet child({ props: tooltipProps })}
            <Button
              {...mergeProps(
                tooltipProps,
                {
                  onblur: () => (triggerFocused = false),
                  onfocus: () => (triggerFocused = true),
                  onpointerenter: () => (triggerHovered = true),
                  onpointerleave: () => (triggerHovered = false),
                },
                dropdownProps,
              )}
              variant="ghost"
              size="icon"
              class={cn(
                "size-7 text-muted-foreground desktop:hover:bg-muted-foreground/25",
                menuOpen && "bg-muted-foreground/25 text-primary",
              )}
              aria-label={m.sidebar_chrome_recent_posts()}
            >
              <Clock3 class="size-4" />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>{m.sidebar_chrome_recent_posts()}</Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Dropdown.Trigger>

  <Dropdown.Content
    align="start"
    sideOffset={8}
    class="max-h-[calc(100vh-3rem)] w-[min(30rem,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1.5"
    onOpenAutoFocus={(event) => event.preventDefault()}
  >
    {#if menuItems.length > 0}
      <Dropdown.Group>
        {#each menuItems as item, index (item.postId)}
          {#if index === 0 || item.group !== menuItems[index - 1]?.group}
            <Dropdown.GroupHeading
              class="px-2 pb-1 pt-2 text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground first:pt-1"
            >
              {item.group}
            </Dropdown.GroupHeading>
          {/if}
          <Dropdown.Item class="h-8 gap-2 px-2 py-1 text-sm" onSelect={() => openPost(item)}>
            <span class="w-5 shrink-0 text-center text-base leading-none" aria-hidden="true">
              {item.teamEmoji}
            </span>
            <span class="min-w-0 flex-1 truncate">{item.title}</span>
            {#if item.time}
              <span class="shrink-0 text-xs tabular-nums text-muted-foreground">{item.time}</span>
            {/if}
          </Dropdown.Item>
        {/each}
      </Dropdown.Group>
    {:else if recentPosts.loading}
      <div class="flex flex-col" role="status" aria-label={m.sidebar_chrome_recent_posts_loading()}>
        {#each SKELETON_ROWS as row (row)}
          <div class="flex h-8 items-center gap-2 px-2 py-1">
            <Skeleton class="size-4 rounded-sm" />
            <Skeleton class="h-3.5 flex-1" />
            <Skeleton class="h-3 w-7" />
          </div>
        {/each}
      </div>
    {:else if recentPosts.error}
      <p class="px-3 py-5 text-center text-sm text-muted-foreground">
        {m.sidebar_chrome_recent_posts_unavailable()}
      </p>
    {:else}
      <p class="px-3 py-5 text-center text-sm text-muted-foreground">
        {m.sidebar_chrome_recent_posts_empty()}
      </p>
    {/if}
  </Dropdown.Content>
</Dropdown.Root>
