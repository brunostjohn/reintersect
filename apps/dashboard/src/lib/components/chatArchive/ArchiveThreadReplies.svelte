<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { ArchiveMessage, ArchiveNeighbour } from "./archiveGrouping";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { Button, Shimmer } from "@reintersect/ui";
  import { queries, SLACK_THREAD_REPLY_LIMIT } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useArchiveExpansion } from "./archiveExpansion.svelte";
  import { formatReplySummary } from "./archiveGrouping";
  import { provideArchiveMessageIndex } from "./archiveMessageIndex.svelte";

  interface Props {
    message: ArchiveMessage;
    circleSlug: string;
    provider: ChatImportProvider;
    reply: Snippet<[ArchiveMessage, ArchiveNeighbour]>;
  }

  const { message, circleSlug, provider, reply }: Props = $props();

  const expansion = useArchiveExpansion();

  const expanded = $derived(expansion.isExpanded(message.id));
  const summary = $derived(
    formatReplySummary({
      replyCount: message.replyCount,
      latestReplyAt: message.latestReplyAt,
      now: Date.now(),
    }),
  );
  const repliesId = $derived(`archive-replies-${message.id}`);

  const threadQuery = useZeroQuery(() =>
    expanded
      ? queries.chatArchive.thread({
          circleSlug,
          provider,
          sourceChannelId: message.sourceChannelId,
          sourceThreadId: message.sourceThreadId ?? message.sourceMessageId,
        })
      : undefined,
  );
  const replies = $derived(threadQuery.current ?? []);

  provideArchiveMessageIndex(() => replies);
</script>

<div class="mt-1 flex flex-col">
  <button
    type="button"
    class="-ml-1.5 flex h-7 w-fit items-center gap-1 rounded-md px-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    aria-expanded={expanded}
    aria-controls={repliesId}
    onclick={() => expansion.toggle(message.id)}
  >
    <ChevronRight
      class={["size-3.5 transition-transform", expanded && "rotate-90"]}
      aria-hidden="true"
    />
    {summary}
  </button>

  {#if expanded}
    <div id={repliesId} class="-ml-4 mt-1 flex flex-col border-l border-border/70 pb-1">
      {#if threadQuery.error}
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-1">
          <p class="text-[13px] text-muted-foreground" role="alert">
            {m.chat_archive_replies_error()}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            class="h-7"
            onclick={() => threadQuery.refetch()}
          >
            {m.common_actions_try_again()}
          </Button>
        </div>
      {:else if threadQuery.loading}
        <Shimmer class="px-4 py-1 text-[13px] text-muted-foreground">
          {m.chat_archive_replies_loading({ count: message.replyCount })}
        </Shimmer>
      {:else if threadQuery.notFound}
        <p class="px-4 py-1 text-[13px] text-muted-foreground">
          {m.chat_archive_replies_none({ provider })}
        </p>
      {:else}
        {#each replies as replyMessage, index (replyMessage.id)}
          {@render reply(replyMessage, index === 0 ? undefined : replies[index - 1])}
        {/each}
        {#if message.replyCount > SLACK_THREAD_REPLY_LIMIT}
          <p class="px-4 py-1 text-[13px] text-muted-foreground">
            {m.chat_archive_replies_limit({ limit: SLACK_THREAD_REPLY_LIMIT })}
          </p>
        {/if}
      {/if}
    </div>
  {/if}
</div>
