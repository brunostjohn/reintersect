<script lang="ts">
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import { sortPathDepth, sortPathRootId, subtreeRange } from "@reintersect/database/ulid";
  import { cn, Separator } from "@reintersect/ui";
  import Reply from "$lib/components/teams/postView/Reply.svelte";
  import ReplySkeleton from "$lib/components/teams/postView/ReplySkeleton.svelte";
  import Subreply from "$lib/components/teams/postView/Subreply.svelte";
  import ThreadFooter from "$lib/components/teams/postView/ThreadFooter.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { useRowSync } from "$lib/components/zero";
  import { useRowInteractive } from "$lib/hooks";

  interface Props {
    event: ConversationEvent;
    nextEvent?: ConversationEvent | null | undefined;
    teamSlug: string;
  }

  const { event, nextEvent, teamSlug }: Props = $props();

  const composer = useThreadComposerState();
  const rowSync = useRowSync<ConversationEvent>();

  let blockElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => blockElement);

  const depth = $derived(sortPathDepth(event.sortPath));
  const isBlockStart = $derived(depth === 0);
  const isBlockEnd = $derived(
    nextEvent === undefined ||
      (nextEvent !== null && sortPathRootId(nextEvent.sortPath) !== sortPathRootId(event.sortPath)),
  );

  const rootReplyId = $derived.by(() => {
    if (!event.reply) return null;
    if (depth === 0) return event.reply.id;
    return event.reply.repliesToId ?? event.reply.id;
  });

  const composerOpen = $derived(rootReplyId !== null && composer.isOpen(rootReplyId));

  const handleThreadReplyClick = () => {
    if (rootReplyId === null) return;
    composer.open(rootReplyId);
  };

  const handleDeleted = () => {
    if (rowSync === undefined) return;

    const { min, max } = subtreeRange(event.sortPath);
    const subtreeKeys = rowSync.rows
      .filter((row) => row.sortPath >= min && row.sortPath <= max)
      .map((row) => row.replyId ?? row.id);
    rowSync.remove([event.replyId ?? event.id, ...subtreeKeys]);
  };
</script>

{#if event.reply}
  <div
    class={cn(
      "mx-auto w-full max-w-screen-xl px-2 sm:px-6 lg:px-8",
      isBlockStart && "pt-2",
      isBlockEnd && "pb-2",
    )}
    bind:this={blockElement}
  >
    <div
      class={cn(
        "mx-auto flex flex-col border-x bg-muted/50",
        isBlockStart && "rounded-t-lg border-t",
        isBlockEnd && "rounded-b-lg border-b",
      )}
      data-permalink-ring=""
    >
      {#if depth === 0}
        <Reply reply={event.reply} {teamSlug} onDeleted={handleDeleted} />
      {:else}
        <Separator />
        <Subreply
          reply={event.reply}
          onReplySelect={handleThreadReplyClick}
          openWriteThread={composerOpen}
          {teamSlug}
          onDeleted={handleDeleted}
        />
      {/if}

      {#if isBlockEnd}
        <ThreadFooter
          postId={event.rootPostId}
          {rootReplyId}
          {composerOpen}
          anchorKey={event.replyId ?? event.id}
          live={interactive.ready}
        />
      {/if}
    </div>
  </div>
{:else}
  <ReplySkeleton />
{/if}
