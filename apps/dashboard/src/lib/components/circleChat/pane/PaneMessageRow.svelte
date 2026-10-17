<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { chatMessagePath } from "@reintersect/effect/schema";
  import { setRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { cn, Timestamp } from "@reintersect/ui";
  import ChatMessageExtras from "$lib/components/chatSurface/ChatMessageExtras.svelte";
  import { useChatExtras } from "$lib/components/chatSurface/chatExtras.svelte";
  import AppInvokedLine from "$lib/components/circleChat/apps/invocations/AppInvokedLine.svelte";
  import ChatMessageActions from "$lib/components/circleChat/chat/ChatMessageActions.svelte";
  import ChatMessageEditor from "$lib/components/circleChat/chat/ChatMessageEditor.svelte";
  import ChatReactions from "$lib/components/circleChat/chat/ChatReactions.svelte";
  import ChatReplyLine from "$lib/components/circleChat/chat/ChatReplyLine.svelte";
  import ChatRowFlash from "$lib/components/circleChat/chat/ChatRowFlash.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { holdsBlock } from "$lib/components/circleChat/chat/chatReferenceHosts.svelte";
  import { replyTargetOf } from "$lib/components/circleChat/chat/chatRowActions";
  import { REPLY_TARGET_CLASS } from "$lib/components/circleChat/chat/chatRowHighlight";
  import { useChatRowMenu } from "$lib/components/circleChat/chat/chatRowMenu.svelte";
  import DeleteChatMessageDialog from "$lib/components/circleChat/chat/DeleteChatMessageDialog.svelte";
  import MessageReferenceHost from "$lib/components/circleChat/chat/MessageReferenceHost.svelte";
  import { useMessageReactions } from "$lib/components/circleChat/chat/messageReactions.svelte";
  import { useTapReveal } from "$lib/components/circleChat/chat/tapReveal.svelte";
  import { blurReveal } from "$lib/components/circleChat/machine/agreedMotion.svelte";
  import ChatReplyHint from "$lib/components/circleChat/machine/ChatReplyHint.svelte";
  import ChatMessageBody from "$lib/components/circleChat/quotes/ChatMessageBody.svelte";
  import ChatAttachmentTray from "$lib/components/circleChat/tray/ChatAttachmentTray.svelte";
  import MovedTimestamp from "$lib/components/dms/move/MovedTimestamp.svelte";
  import {
    ActorAvatar,
    ActorChip,
    hoverCardMemberId,
    MEMBER_NAME_LINK_CLASS,
    MemberHoverCard,
  } from "$lib/components/identity";
  import ChatStatusMarker from "$lib/components/memberStatus/ChatStatusMarker.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import { useHover, useRowInteractive } from "$lib/hooks";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { copyPaneMessageLink } from "./paneMessageCopy";
  import { paneMessageEditKey } from "./paneTimeline";

  interface Props {
    row: ChatMessageRow;
    grouped: boolean;
  }

  const { row, grouped }: Props = $props();

  const interaction = useChatInteraction();
  const reactions = useMessageReactions(() => row);
  const extras = useChatExtras();
  const menu = useChatRowMenu();

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  const hover = useHover(() => interactive.ready);
  const tap = useTapReveal(
    () => rowElement,
    () => interactive.ready,
  );
  setRichContentInteractive(() => interactive.ready);

  let emojiPickerOpen = $state(false);

  const messageId = $derived(row.messageId);
  const editKey = $derived(paneMessageEditKey(messageId));
  const isEditing = $derived(editDrafts.has(editKey));
  const chatHref = $derived(chatMessagePath({ teamSlug: interaction.teamSlug, messageId }));
  const menuOpen = $derived(menu?.isOpenFor(messageId) ?? false);
  const pinned = $derived(tap.pinned || emojiPickerOpen || menuOpen);
  const active = $derived(interactive.ready && !isEditing && (hover.current || pinned));
  const replying = $derived(interaction.isReplyTarget(messageId));
  const authorMemberId = $derived(hoverCardMemberId(row.author.identity));
  const memoKey = $derived(`${messageId}:${row.updatedAt}`);
  const referenceBlocks = $derived(holdsBlock(row.content));

  const reply = () => {
    interaction.reply(replyTargetOf(row));
  };

  const replyWith = (content: ReadonlyArray<JSONContent>) => {
    reply();
    interaction.insertIntoComposer(content);
  };

  const showInChat = () => interaction.jumpToMessage(row.messageId);

  const showInChatFromLink = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    showInChat();
  };

  const copyLink = () => {
    copyPaneMessageLink({ teamSlug: interaction.teamSlug, messageId });
  };

  const startEdit = () => {
    editDrafts.start(editKey, row.sourceContent);
  };

  $effect(() => menu?.register(messageId, () => row));
</script>

{#snippet time(className: string)}
  <a
    href={chatHref}
    class={cn(
      "flex items-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
    )}
    onclick={showInChatFromLink}
  >
    {#if row.saidAt != null}
      <MovedTimestamp saidAt={row.saidAt} movedAt={row.createdAt} live={interactive.ready} />
    {:else}
      <Timestamp size="xs" time={row.createdAt} variant="timeOfDay" live={interactive.ready} />
    {/if}
    <span class="sr-only">{m.circle_chat_pane_show_in_chat()}</span>
  </a>
{/snippet}

<div
  class="relative isolate [-webkit-tap-highlight-color:transparent]"
  data-circle-pane-message={row.messageId}
  data-reply-target={replying ? "" : undefined}
  bind:this={rowElement}
  {@attach hover.attachment}
>
  <ChatRowFlash />

  {#if menu !== undefined && menu.deleting === row.messageId}
    <DeleteChatMessageDialog
      bind:open={
        () => menu.deleting === row.messageId,
        (next) => {
          if (!next) menu.deleting = null;
        }
      }
      {row}
    />
  {/if}

  <div
    class={cn(
      "group/pane-row block px-4 pb-0.5 transition-colors",
      grouped ? "pt-0.5" : "pt-2",
      active && !replying && "bg-muted/30",
      replying && REPLY_TARGET_CLASS,
    )}
  >
    {#if row.invocation}
      <AppInvokedLine invokedBy={row.invocation} />
    {:else if row.replyTo}
      <ChatReplyLine target={row.replyTo} />
    {/if}

    <div class="flex gap-3">
      <div class="relative w-8 shrink-0">
        {#if grouped}
          {@render time(
            "absolute left-1/2 top-0 h-[1.5em] -translate-x-1/2 whitespace-nowrap text-sm opacity-0 transition-opacity group-hover/pane-row:opacity-100 focus-visible:opacity-100",
          )}
        {:else}
          <MemberHoverCard
            memberId={authorMemberId}
            live={interactive.ready}
            decorative
            class="flex size-8 rounded-full"
          >
            <ActorAvatar identity={row.author.identity} sizes="32px" class="size-8" presence />
          </MemberHoverCard>
        {/if}
      </div>

      <div class="min-w-0 flex-1">
        {#if !grouped}
          <div class="flex min-w-0 items-center gap-2">
            <p class="truncate text-sm font-semibold leading-5">
              <MemberHoverCard
                memberId={authorMemberId}
                live={interactive.ready}
                class={MEMBER_NAME_LINK_CLASS}
              >
                {row.author.name}
              </MemberHoverCard>
            </p>
            <ChatStatusMarker memberId={authorMemberId} live={interactive.ready} class="-ml-1" />
            <ActorChip identity={row.author.identity} size="row" />
            {@render time("shrink-0")}
            {#if row.editedAt}
              <EditedTimestamp editedAt={row.editedAt} live={interactive.ready} />
            {/if}
          </div>
        {/if}

        {#if referenceBlocks}
          <MessageReferenceHost
            messageId={row.messageId}
            content={row.content}
            live={interactive.ready}
          >
            {@render message()}
          </MessageReferenceHost>
        {:else}
          {@render message()}
        {/if}
      </div>
    </div>
  </div>

  {#if interactive.ready && !isEditing}
    <ChatMessageActions
      open={active}
      {pinned}
      bind:emojiPickerOpen
      onReact={(emoji) => reactions.react(emoji, "reaction_picker")}
      primaryAction={row.author.isViewer
        ? { kind: "edit", onSelect: startEdit }
        : { kind: "reply", onSelect: reply }}
      onCopyLink={copyLink}
      onShowInChat={showInChat}
      onMore={() => menu?.openFrom(row.messageId)}
    />
  {/if}
</div>

{#snippet message()}
  {#if isEditing}
    <ChatMessageEditor class="mt-1" messageId={row.messageId} {editKey} />
  {:else}
    <div class="flex min-w-0 items-start gap-2">
      <div class={cn("min-w-0 flex-1 break-words", row.isGif && "max-w-80")}>
        {#if row.content}
          <ChatMessageBody
            messageId={row.messageId}
            content={row.content}
            {memoKey}
            integrationBlocks={row.integrationBlocks}
            gif={row.isGif}
            onquote={replyWith}
          />
        {/if}
      </div>

      {#if grouped && row.editedAt}
        <span class="shrink-0 pt-1">
          <EditedTimestamp editedAt={row.editedAt} live={interactive.ready} />
        </span>
      {/if}
    </div>

    {#if row.attachments.length > 0}
      <ChatAttachmentTray items={row.attachments} onreply={replyWith} class="mt-1.5" />
    {/if}
    {#if row.hint}
      <div in:blurReveal>
        <ChatReplyHint
          hint={row.hint}
          messageId={row.messageId}
          filing={row.filing}
          surface="pane"
          live={interactive.ready}
          class="mt-1"
        />
      </div>
    {/if}
    {#if extras?.has(row.messageId)}
      <ChatMessageExtras messageId={row.messageId} live={interactive.ready} class="mt-1" />
    {/if}
    {#if row.reactions.length > 0}
      <ChatReactions
        groups={row.reactions}
        onReact={reactions.react}
        onUnreact={reactions.unreact}
        live={interactive.ready}
        class="mt-1"
      />
    {/if}
  {/if}
{/snippet}
