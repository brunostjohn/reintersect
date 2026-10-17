<script lang="ts">
  import type { ConversationEvent, ConversationListController, DecisionPost } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import {
    CONVERSATION_EVENTS_PAGE_SIZE,
    getConversationEventPageQuery,
    queries,
  } from "@reintersect/zero";
  import { postCounts } from "@reintersect/zero/helpers";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import ConversationEventRow from "./ConversationEventRow.svelte";
  import ReplySkeleton from "./ReplySkeleton.svelte";

  interface Props {
    controller?: ConversationListController;
    post: DecisionPost;
    teamSlug: string;
    permalinkID: string | null;
    selectedThreadId: string | null;
    viewportInsetTop: number;
    viewportInsetBottom: number;
  }

  let {
    controller = $bindable(),
    post,
    teamSlug,
    permalinkID,
    selectedThreadId,
    viewportInsetTop,
    viewportInsetBottom,
  }: Props = $props();

  const appShell = useAppShellContext();

  const compareEvents = (a: ConversationEvent, b: ConversationEvent) => {
    if (a.sortPath === b.sortPath) return 0;
    return a.sortPath < b.sortPath ? -1 : 1;
  };

  const hasRows = $derived((controller?.total ?? 0) > 0);
  const hasEvents = $derived(postCounts(post).eventCount > 0);

  let painted = $state(false);
  $effect(() => {
    if (painted || !hasRows) return;

    const frames = { id: 0 };
    frames.id = requestAnimationFrame(() => {
      frames.id = requestAnimationFrame(() => (painted = true));
    });
    return () => cancelAnimationFrame(frames.id);
  });
  const replyOverscan = $derived(painted ? 10 : 1);
</script>

<ZeroVirtualList
  bind:controller
  getScrollElement={() => appShell.mainContent}
  historyKey={`post-${post.id}`}
  {permalinkID}
  listDir="forward"
  listContextParams={{ postId: post.id }}
  getSingleQuery={({ id }) => ({
    query: queries.events.conversationEventByRowKey({
      postId: post.id,
      teamId: post.teamId,
      rowKey: id,
    }),
    options: { ttl: "1m" },
  })}
  toStartRow={(row) => ({ id: row.id, sortPath: row.sortPath })}
  getPageQuery={({ limit, start, dir, inclusive }) => ({
    query: getConversationEventPageQuery({
      limit,
      start,
      dir,
      inclusive,
      postId: post.id,
      teamId: post.teamId,
    }),
    options: { ttl: "1m" },
  })}
  getRowKey={(row) => row.replyId ?? row.id}
  compareRows={compareEvents}
  pageSize={CONVERSATION_EVENTS_PAGE_SIZE}
  itemSize={200}
  overscan={replyOverscan}
  {viewportInsetTop}
  {viewportInsetBottom}
  class="mx-auto max-w-screen-xl"
>
  {#snippet children(event, _index, previousEvent, nextEvent)}
    <ConversationEventRow
      {event}
      {previousEvent}
      {nextEvent}
      teamId={post.teamId}
      {teamSlug}
      {selectedThreadId}
    />
  {/snippet}
  {#snippet permalinkNotFound()}
    <p class="p-8 text-center text-muted-foreground">{m.circles_post_reply_not_found()}</p>
  {/snippet}

  {#snippet listSkeleton()}
    {#if hasEvents}
      <ReplySkeleton />
      <ReplySkeleton />
      <ReplySkeleton />
    {/if}
  {/snippet}

  {#snippet edgeIndicator()}
    <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
  {/snippet}
</ZeroVirtualList>
