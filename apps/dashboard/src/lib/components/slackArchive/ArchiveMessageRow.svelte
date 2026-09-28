<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ArchiveMessage, ArchiveNeighbour } from "./archiveGrouping";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath } from "@reintersect/effect/schema";
  import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
  import { FacehashAvatar, Timestamp } from "@reintersect/ui";
  import ArchiveDaySeparator from "./ArchiveDaySeparator.svelte";
  import ArchiveFileCard from "./ArchiveFileCard.svelte";
  import ArchiveMessageRow from "./ArchiveMessageRow.svelte";
  import ArchiveReactions from "./ArchiveReactions.svelte";
  import ArchiveThreadReplies from "./ArchiveThreadReplies.svelte";
  import { continuesArchiveGroup, startsArchiveDay } from "./archiveGrouping";

  interface Props {
    message: ArchiveMessage;
    previous: ArchiveNeighbour;
    circleSlug: string;
    showChannel: boolean;
    variant?: "feed" | "reply";
  }

  const { message, previous, circleSlug, showChannel, variant = "feed" }: Props = $props();

  const startsDay = $derived(variant === "feed" && startsArchiveDay({ message, previous }));
  const grouped = $derived(!startsDay && continuesArchiveGroup({ message, previous }));
  const authorName = $derived(
    message.author?.displayName || message.author?.realName || m.slack_archive_former_member(),
  );
  const avatarId = $derived(message.author?.id ?? message.authorSlackUserId ?? message.id);
  const content = $derived(message.content as JSONContent | null);
  const hasThread = $derived(
    variant === "feed" && message.kind === "threadParent" && message.replyCount > 0,
  );
</script>

{#if startsDay}
  <ArchiveDaySeparator createdAt={message.createdAt} />
{/if}

<div
  class={["flex max-w-full gap-3 overflow-x-clip px-4 pb-0.5", grouped ? "pt-0.5" : "pt-3"]}
  data-permalink-ring=""
>
  <div class="w-8 shrink-0">
    {#if !grouped}
      <FacehashAvatar
        id={avatarId}
        name={authorName}
        imageUrl={message.author?.avatarUrl ?? undefined}
        class="size-8"
      />
    {/if}
  </div>

  <div class="min-w-0 flex-1">
    {#if !grouped}
      <div class="flex min-w-0 items-baseline gap-2">
        <p class="truncate text-sm font-semibold leading-5">{authorName}</p>
        <Timestamp size="xs" time={message.createdAt} variant="timeOfDay" live={false} />
        {#if showChannel}
          <p class="truncate text-[11px] font-medium leading-4 text-muted-foreground">
            #{message.slackChannelName}
          </p>
        {/if}
      </div>
    {/if}

    <div class="overflow-wrap-anywhere break-words">
      {#if content}
        <MaybeStaticContent
          {content}
          memoKey={`${message.id}:${message.importedAt}:${message.editedAt ?? ""}`}
          type="comments"
          config={READ_ONLY_RICH_TEXT_CONFIG}
        />
      {:else if message.plainText.length > 0}
        <p class="whitespace-pre-wrap text-sm leading-6">{message.plainText}</p>
      {/if}
    </div>

    {#if message.files.length > 0}
      <div class="mt-1.5 flex flex-col gap-1.5">
        {#each message.files as file (file.id)}
          <ArchiveFileCard {file} />
        {/each}
      </div>
    {/if}

    <ArchiveReactions reactions={message.reactions} />

    {#if message.postId}
      <a
        href={conversationPath({ postId: message.postId, teamSlug: circleSlug })}
        class="mt-1 inline-flex h-7 items-center gap-1 rounded-md text-[13px] font-medium text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {m.slack_archive_open_conversation()}
        <ArrowRight class="size-3.5" aria-hidden="true" />
      </a>
    {/if}

    {#if hasThread}
      <ArchiveThreadReplies {message} {circleSlug}>
        {#snippet reply(replyMessage, previousReply)}
          <ArchiveMessageRow
            message={replyMessage}
            previous={previousReply}
            {circleSlug}
            showChannel={false}
            variant="reply"
          />
        {/snippet}
      </ArchiveThreadReplies>
    {/if}
  </div>
</div>
