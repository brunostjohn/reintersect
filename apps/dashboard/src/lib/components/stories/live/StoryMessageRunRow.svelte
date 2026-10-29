<script lang="ts">
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import { useRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui";
  import { Array } from "effect";
  import ChatReactions from "$lib/components/circleChat/chat/ChatReactions.svelte";
  import ChatTimestamp from "$lib/components/circleChat/chat/ChatTimestamp.svelte";
  import { useMessageReactions } from "$lib/components/circleChat/chat/messageReactions.svelte";
  import ChatMessageBody from "$lib/components/circleChat/quotes/ChatMessageBody.svelte";
  import ChatAttachmentTray from "$lib/components/circleChat/tray/ChatAttachmentTray.svelte";
  import { trayVoiceMemos } from "$lib/components/circleChat/tray/traySplit";
  import {
    ActorAvatar,
    ActorChip,
    hoverCardMemberId,
    MEMBER_NAME_LINK_CLASS,
    MemberHoverCard,
  } from "$lib/components/identity";
  import StoryRunMemo from "./StoryRunMemo.svelte";

  interface Props {
    row: ChatMessageRow;
    grouped: boolean;
  }

  const { row, grouped }: Props = $props();

  const reactions = useMessageReactions(() => row);
  const interactive = useRichContentInteractive();

  const memoKey = $derived(`${row.messageId}:${row.updatedAt}`);
  const memos = $derived(trayVoiceMemos(row.attachments));
  const authorMemberId = $derived(hoverCardMemberId(row.author.identity));
  const body = $derived(
    Array.some(
      row.content?.content ?? [],
      (node) => node.type !== "paragraph" || (node.content?.length ?? 0) > 0,
    )
      ? row.content
      : null,
  );
</script>

<div
  class={cn("flex min-w-0 gap-3 pb-0.5", grouped ? "pt-0.5" : "pt-2")}
  data-story-run-message={row.messageId}
>
  <div class="w-8 shrink-0">
    {#if !grouped}
      <MemberHoverCard
        memberId={authorMemberId}
        live={interactive.current}
        decorative
        class="flex size-8 rounded-full"
      >
        <ActorAvatar identity={row.author.identity} sizes="32px" class="size-8" />
      </MemberHoverCard>
    {/if}
  </div>

  <div class="min-w-0 flex-1">
    {#if !grouped}
      <div class="flex min-w-0 items-center gap-2">
        <p class="m-0 truncate text-sm font-semibold leading-5">
          <MemberHoverCard
            memberId={authorMemberId}
            live={interactive.current}
            class={MEMBER_NAME_LINK_CLASS}
          >
            {row.author.name}
          </MemberHoverCard>
        </p>
        <span class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
          <ActorChip identity={row.author.identity} size="row" />
          <ChatTimestamp time={row.createdAt} live={interactive.current} class="shrink-0" />
        </span>
      </div>
    {/if}

    {#if body}
      <div class={cn("min-w-0 break-words", row.isGif && "max-w-80")}>
        <ChatMessageBody
          messageId={row.messageId}
          content={body}
          {memoKey}
          integrationBlocks={row.integrationBlocks}
          gif={row.isGif}
          class="tiptap-island"
        />
      </div>
    {/if}
    {#each memos as voice (voice.attrs.id)}
      <StoryRunMemo attrs={voice.attrs} memo={voice.memo} class="mt-1.5" />
    {/each}
    {#if row.attachments.length > memos.length}
      <ChatAttachmentTray items={row.attachments} class="mt-1.5 w-80 max-w-full" />
    {/if}
    {#if row.reactions.length > 0}
      <ChatReactions
        groups={row.reactions}
        onReact={reactions.react}
        onUnreact={reactions.unreact}
        live={interactive.current}
        class="mt-1"
      />
    {/if}
  </div>
</div>
