<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ArchiveMessage, ArchiveNeighbour } from "./archiveGrouping";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { Shimmer } from "@reintersect/ui";
  import { queries, SLACK_THREAD_REPLY_LIMIT } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useArchiveExpansion } from "./archiveExpansion.svelte";
  import { formatReplySummary } from "./archiveGrouping";

  interface Props {
    message: ArchiveMessage;
    circleSlug: string;
    reply: Snippet<[ArchiveMessage, ArchiveNeighbour]>;
  }

  const { message, circleSlug, reply }: Props = $props();

  const expansion = useArchiveExpansion();

  const expanded = $derived(expansion.isExpanded(message.id));
  const summary = $derived(
    formatReplySummary({
      replyCount: message.replyCount,
      latestReplyAt: message.latestReplyAt,
      now: Date.now(),
    }),
  );
  const repliesId = $derived(`slack-archive-replies-${message.id}`);

  const threadQuery = useZeroQuery(() =>
    expanded
      ? queries.slackArchive.thread({
          circleSlug,
          slackChannelId: message.slackChannelId,
          threadTs: message.threadTs ?? message.ts,
        })
      : undefined,
  );
  const replies = $derived(threadQuery.current ?? []);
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
        <p class="px-4 py-1 text-[13px] text-muted-foreground">
          {m.slack_archive_replies_error()}
        </p>
      {:else if threadQuery.loading}
        <Shimmer class="px-4 py-1 text-[13px] text-muted-foreground">
          {m.slack_archive_replies_loading({ count: message.replyCount })}
        </Shimmer>
      {:else if threadQuery.notFound}
        <p class="px-4 py-1 text-[13px] text-muted-foreground">{m.slack_archive_replies_none()}</p>
      {:else}
        {#each replies as replyMessage, index (replyMessage.id)}
          {@render reply(replyMessage, index === 0 ? undefined : replies[index - 1])}
        {/each}
        {#if message.replyCount > SLACK_THREAD_REPLY_LIMIT}
          <p class="px-4 py-1 text-[13px] text-muted-foreground">
            {m.slack_archive_replies_limit({ limit: SLACK_THREAD_REPLY_LIMIT })}
          </p>
        {/if}
      {/if}
    </div>
  {/if}
</div>
