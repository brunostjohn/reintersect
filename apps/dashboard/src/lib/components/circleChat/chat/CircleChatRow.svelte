<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ChatMessageRow, ConversationLabel } from "$lib/components/circleChat/types";
  import type { ChatStructure } from "./chatStructure";
  import { setRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { cn, DropdownContextMenu, Timestamp } from "@reintersect/ui";
  import ChatMessageExtras from "$lib/components/chatSurface/ChatMessageExtras.svelte";
  import { useChatExtras } from "$lib/components/chatSurface/chatExtras.svelte";
  import AppInvokedLine from "$lib/components/circleChat/apps/invocations/AppInvokedLine.svelte";
  import { useOptionalConversationCorrections } from "$lib/components/circleChat/corrections/corrections.svelte";
  import MessageConversationMenu from "$lib/components/circleChat/corrections/MessageConversationMenu.svelte";
  import { blurReveal } from "$lib/components/circleChat/machine/agreedMotion.svelte";
  import ChatReplyHint from "$lib/components/circleChat/machine/ChatReplyHint.svelte";
  import { runCardNeeded } from "$lib/components/circleChat/machine/machineRows";
  import RunCardMessage from "$lib/components/circleChat/machine/RunCardMessage.svelte";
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
  import MessagePublicLinkMarker from "$lib/components/publicLinks/MessagePublicLinkMarker.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import { useHover, useRowInteractive } from "$lib/hooks";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import ChatMessageActions from "./ChatMessageActions.svelte";
  import ChatMessageEditor from "./ChatMessageEditor.svelte";
  import ChatMessageMenu from "./ChatMessageMenu.svelte";
  import ChatReactions from "./ChatReactions.svelte";
  import ChatReplyLine from "./ChatReplyLine.svelte";
  import ChatRowFlash from "./ChatRowFlash.svelte";
  import ChatRowTag from "./ChatRowTag.svelte";
  import ChatTimestamp from "./ChatTimestamp.svelte";
  import { chatRowTime } from "./chatGrouping";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import { holdsBlock } from "./chatReferenceHosts.svelte";
  import { replyTargetOf } from "./chatRowActions";
  import { REPLY_TARGET_CLASS } from "./chatRowHighlight";
  import { chatActionsInset, chatActionsTop, EDITED_INLINE } from "./chatRowLayout";
  import { useChatRowMenu } from "./chatRowMenu.svelte";
  import DeleteChatMessageDialog from "./DeleteChatMessageDialog.svelte";
  import MessageReferenceHost from "./MessageReferenceHost.svelte";
  import { useMessageReactions } from "./messageReactions.svelte";
  import { useTapReveal } from "./tapReveal.svelte";

  interface Props {
    row: ChatMessageRow;
    grouped: boolean;
    tag: ConversationLabel | null;
    tagStatus?: boolean;
    structure?: ChatStructure;
    onShowInChat?: () => void;
  }

  const {
    row,
    grouped,
    tag,
    tagStatus = false,
    structure = "inline",
    onShowInChat,
  }: Props = $props();

  const interaction = useChatInteraction();
  const { surface } = interaction;
  const reactions = useMessageReactions(() => row);
  const corrections = useOptionalConversationCorrections();
  const extras = useChatExtras();

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  const live = $derived(
    interactive.ready &&
      interaction.emphasis(row.conversation?.conversationId ?? null) !== "focusDimmed",
  );
  const hover = useHover(() => live);
  const tap = useTapReveal(
    () => rowElement,
    () => live,
  );
  setRichContentInteractive(() => live);

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
  let emojiPickerOpen = $state(false);
  let deleteDialogOpen = $state(false);
  let tagWidth = $state(0);

  const editKey = $derived(surface.editKey(row.messageId));
  const isEditing = $derived(editDrafts.has(editKey));
  const conversationId = $derived(row.conversation?.conversationId ?? null);
  const sharedMenu = useChatRowMenu();
  const menuOpen = $derived(
    sharedMenu === undefined
      ? dropdownOpen || contextMenuOpen
      : sharedMenu.isOpenFor(row.messageId),
  );
  const pinned = $derived(tap.pinned || emojiPickerOpen || menuOpen);
  const active = $derived(live && !isEditing && (hover.current || pinned));
  const memoKey = $derived(`${row.messageId}:${row.updatedAt}`);
  const referenceBlocks = $derived(holdsBlock(row.content));
  const showRun = $derived(runCardNeeded(row));
  const inline = $derived(structure === "inline");
  const tagAtEnd = $derived(tag !== null && (grouped || !inline));
  const actionsInset = $derived(chatActionsInset(tagAtEnd, tagWidth));
  const replying = $derived(interaction.isReplyTarget(row.messageId));

  const reply = () => {
    interaction.reply(replyTargetOf(row));
  };

  const replyWith = (content: ReadonlyArray<JSONContent>) => {
    reply();
    interaction.insertIntoComposer(content);
  };

  const copyLink = () => {
    surface.copyLink(row);
  };

  const quote = $derived(surface.quotes ? replyWith : undefined);

  const openConversation = $derived(
    conversationId === null
      ? undefined
      : () => interaction.openConversation(conversationId, "message_action"),
  );
  const openConversationIntent = $derived(
    conversationId === null
      ? undefined
      : interaction.paneIntent?.attach({ postId: conversationId }),
  );

  const startEdit = () => {
    editDrafts.start(editKey, row.sourceContent);
  };

  const closeMenu = () => {
    dropdownOpen = false;
    contextMenuOpen = false;
  };

  const rowClass = $derived(
    cn(
      "group/chat-row block px-4 pb-0.5 transition-colors",
      grouped ? "pt-0.5" : "pt-2",
      active && !replying && "bg-muted/30",
      replying && REPLY_TARGET_CLASS,
    ),
  );

  const messageId = $derived(row.messageId);
  const authorMemberId = $derived(hoverCardMemberId(row.author.identity));

  $effect(() => sharedMenu?.register(messageId, () => row));
</script>

{#snippet conversationActions()}
  <MessageConversationMenu {row} onclose={closeMenu} />
{/snippet}

<div
  class="relative isolate [-webkit-tap-highlight-color:transparent]"
  data-chat-message={row.messageId}
  data-chat-own={row.author.isViewer ? "" : undefined}
  data-reply-target={replying ? "" : undefined}
  bind:this={rowElement}
  {@attach hover.attachment}
>
  <ChatRowFlash />

  {#if sharedMenu}
    {#if sharedMenu.deleting === row.messageId}
      <DeleteChatMessageDialog
        bind:open={
          () => sharedMenu.deleting === row.messageId,
          (next) => {
            if (!next) sharedMenu.deleting = null;
          }
        }
        {row}
      />
    {/if}

    <div class={rowClass}>
      {@render body()}
    </div>

    {@render actions(() => sharedMenu.openFrom(row.messageId))}
  {:else}
    {#if deleteDialogOpen}
      <DeleteChatMessageDialog bind:open={deleteDialogOpen} {row} />
    {/if}

    <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
      <DropdownContextMenu.Area
        disabled={isEditing || !live}
        shouldOpen={shouldOpenRichContentContextMenu}
        class={rowClass}
      >
        {@render body()}
      </DropdownContextMenu.Area>

      {@render actions()}

      {#if dropdownOpen || contextMenuOpen}
        <ChatMessageMenu
          content={row.sourceContent}
          {row}
          onReply={reply}
          onCopyLink={copyLink}
          onEdit={startEdit}
          onDelete={() => (deleteDialogOpen = true)}
          onOpenConversation={openConversation}
          {onShowInChat}
          conversationActions={corrections === undefined ? undefined : conversationActions}
        />
      {/if}
    </DropdownContextMenu.Root>
  {/if}
</div>

{#snippet body()}
  {#if row.invocation}
    <AppInvokedLine invokedBy={row.invocation} class="lg:pr-52" />
  {:else if row.replyTo}
    <ChatReplyLine target={row.replyTo} class="lg:pr-52" />
  {/if}

  <div class="flex gap-3">
    <div class="relative w-8 shrink-0">
      {#if grouped}
        {#if live}
          <span
            class="absolute left-1/2 top-0 flex h-[1.5em] -translate-x-1/2 items-center whitespace-nowrap text-sm text-muted-foreground opacity-0 transition-opacity group-hover/chat-row:opacity-100"
            data-chat-gutter-time=""
          >
            <Timestamp size="xs" time={chatRowTime(row)} variant="timeOfDay" live={false} />
          </span>
        {/if}
      {:else}
        <MemberHoverCard
          memberId={authorMemberId}
          {live}
          decorative
          class="flex size-8 rounded-full"
        >
          <ActorAvatar identity={row.author.identity} sizes="32px" class="size-8" presence />
        </MemberHoverCard>
      {/if}
    </div>

    <div class="min-w-0 flex-1">
      {#if !grouped}
        <div class={cn("flex min-w-0 items-center gap-2", inline && "lg:pr-48")}>
          <p class="truncate text-sm font-semibold leading-5">
            <MemberHoverCard memberId={authorMemberId} {live} class={MEMBER_NAME_LINK_CLASS}>
              {row.author.name}
            </MemberHoverCard>
          </p>
          <ChatStatusMarker memberId={authorMemberId} {live} class="-ml-1" />
          <span class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
            <ActorChip identity={row.author.identity} size="row" />
            {#if row.saidAt != null}
              <MovedTimestamp saidAt={row.saidAt} movedAt={row.createdAt} {live} class="shrink-0" />
            {:else}
              <ChatTimestamp time={row.createdAt} {live} class="shrink-0" />
            {/if}
          </span>
          <MessagePublicLinkMarker {row} />
          {#if tag}
            <ChatRowTag
              label={tag}
              {structure}
              placement="header"
              status={tagStatus}
              {live}
              measure={live}
              bind:width={tagWidth}
            />
          {/if}
        </div>
      {/if}

      {#if referenceBlocks}
        <MessageReferenceHost
          messageId={row.messageId}
          content={row.content}
          live={live && surface.kind === "circle"}
        >
          {@render message()}
        </MessageReferenceHost>
      {:else}
        {@render message()}
      {/if}
    </div>
  </div>
{/snippet}

{#snippet actions(onMore?: () => void)}
  {#if live && !isEditing}
    <ChatMessageActions
      open={active}
      {pinned}
      inset={actionsInset}
      top={chatActionsTop(grouped)}
      bind:emojiPickerOpen
      onReact={(emoji) => reactions.react(emoji, "reaction_picker")}
      primaryAction={row.author.isViewer
        ? { kind: "edit", onSelect: startEdit }
        : { kind: "reply", onSelect: reply }}
      onCopyLink={copyLink}
      onOpenConversation={openConversation}
      {openConversationIntent}
      {onShowInChat}
      {onMore}
    />
  {/if}
{/snippet}

{#snippet message()}
  {#if isEditing}
    <ChatMessageEditor class="mt-1" messageId={row.messageId} {editKey} />
  {:else}
    <div class="flex min-w-0 items-start gap-2">
      <div
        class={cn("min-w-0 flex-1 break-words", row.editedAt && EDITED_INLINE, row.isGif && "max-w-80")}
      >
        {#if row.content}
          <ChatMessageBody
            messageId={row.messageId}
            content={row.content}
            {memoKey}
            integrationBlocks={row.integrationBlocks}
            gif={row.isGif}
            onquote={quote}
          />
        {/if}
        {#if row.editedAt}
          <span class="ml-1 whitespace-nowrap align-baseline" data-chat-edited="">
            <EditedTimestamp editedAt={row.editedAt} {live} />
          </span>
        {/if}
      </div>

      {#if grouped && tag}
        <ChatRowTag
          label={tag}
          {structure}
          placement="line"
          status={tagStatus}
          {live}
          measure={live}
          bind:width={tagWidth}
        />
      {/if}
    </div>

    {#if grouped}
      <MessagePublicLinkMarker {row} class="mt-1" />
    {/if}

    {#if row.run && showRun}
      <RunCardMessage run={row.run} class="mt-1.5" />
    {/if}

    {#if row.attachments.length > 0}
      <ChatAttachmentTray items={row.attachments} onreply={quote} class="mt-1.5" />
    {/if}
    {#if row.hint}
      <div in:blurReveal>
        <ChatReplyHint
          hint={row.hint}
          messageId={row.messageId}
          filing={row.filing}
          surface="chat"
          {live}
          class="mt-1"
        />
      </div>
    {/if}
    {#if extras?.has(row.messageId)}
      <ChatMessageExtras messageId={row.messageId} {live} class="mt-1" />
    {/if}
    {#if row.reactions.length > 0}
      <ChatReactions
        groups={row.reactions}
        onReact={reactions.react}
        onUnreact={reactions.unreact}
        {live}
        class="mt-1"
      />
    {/if}
  {/if}
{/snippet}
