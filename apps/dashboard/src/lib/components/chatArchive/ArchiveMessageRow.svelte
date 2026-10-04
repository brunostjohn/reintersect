<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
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
  import ArchiveReplyLine from "./ArchiveReplyLine.svelte";
  import ArchiveThreadReplies from "./ArchiveThreadReplies.svelte";
  import { continuesArchiveGroup, startsArchiveDay } from "./archiveGrouping";

  interface Props {
    message: ArchiveMessage;
    previous: ArchiveNeighbour;
    circleSlug: string;
    provider: ChatImportProvider;
    showChannel: boolean;
    variant?: "feed" | "reply";
  }

  const {
    message,
    previous,
    circleSlug,
    provider,
    showChannel,
    variant = "feed",
  }: Props = $props();

  const startsDay = $derived(variant === "feed" && startsArchiveDay({ message, previous }));
  const replyTo = $derived(message.replyToSourceMessageId);
  const grouped = $derived(
    !startsDay && replyTo === null && continuesArchiveGroup({ message, previous }),
  );
  const authorName = $derived(
    message.author?.displayName ||
      message.author?.realName ||
      m.chat_archive_former_member({ provider }),
  );
  const avatarId = $derived(message.author?.id ?? message.authorSourceUserId ?? message.id);
  const content = $derived(message.content as JSONContent | null);
  const title = $derived(message.kind === "threadParent" ? message.threadTitle?.trim() : null);
  const titleTailStart = $derived(title?.search(/\S+$/) ?? 0);
  const conversationHref = $derived(
    message.postId ? conversationPath({ postId: message.postId, teamSlug: circleSlug }) : null,
  );
  const hasThread = $derived(
    variant === "feed" && message.kind === "threadParent" && message.replyCount > 0,
  );
</script>

{#if startsDay}
  <ArchiveDaySeparator createdAt={message.createdAt} />
{/if}

<div
  class={["max-w-full overflow-x-clip px-4 pb-0.5", grouped ? "pt-0.5" : "pt-3"]}
  data-permalink-ring=""
>
  {#if replyTo !== null}
    <ArchiveReplyLine {message} replyToSourceMessageId={replyTo} {circleSlug} {provider} />
  {/if}

  <div class="flex gap-3">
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
              #{message.sourceChannelName}
            </p>
          {/if}
        </div>
      {/if}

      {#if title}
        {#if conversationHref}
          <a
            href={conversationHref}
            class="mt-0.5 block w-fit max-w-full text-pretty rounded-sm text-base font-semibold leading-6 underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {title.slice(0, titleTailStart)}
            <!-- biome-ignore format: the last word and the arrow must stay adjacent with no whitespace text node between them -->
            <span class="whitespace-nowrap">{title.slice(titleTailStart)}<ArrowRight class="ml-1.5 inline-block size-3.5 align-middle" aria-hidden="true" /></span>
          </a>
        {:else}
          <p class="mt-0.5 text-pretty text-base font-semibold leading-6">{title}</p>
        {/if}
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
            <ArchiveFileCard {file} {provider} />
          {/each}
        </div>
      {/if}

      <ArchiveReactions reactions={message.reactions} />

      {#if conversationHref && !title}
        <a
          href={conversationHref}
          class="mt-1 inline-flex h-7 items-center gap-1 rounded-md text-[13px] font-medium text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.chat_archive_open_conversation()}
          <ArrowRight class="size-3.5" aria-hidden="true" />
        </a>
      {/if}

      {#if hasThread}
        <ArchiveThreadReplies {message} {circleSlug} {provider}>
          {#snippet reply(replyMessage, previousReply)}
            <ArchiveMessageRow
              message={replyMessage}
              previous={previousReply}
              {circleSlug}
              {provider}
              showChannel={false}
              variant="reply"
            />
          {/snippet}
        </ArchiveThreadReplies>
      {/if}
    </div>
  </div>
</div>
