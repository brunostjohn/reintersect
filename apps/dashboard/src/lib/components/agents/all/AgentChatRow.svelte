<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { RecencyGroup } from "./recencyGroup";
  import type { AgentConversationRow } from "./types";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pin from "@lucide/svelte/icons/pin";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu, Timestamp, useIsPhone } from "@reintersect/ui";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import { resolve } from "$app/paths";
  import {
    useConversationArchive,
    useConversationMuteState,
    useConversationReadState,
    useConversationRowDialogs,
    useCopyConversation,
    useInlineRename,
  } from "$lib/components/agents/hooks";
  import {
    conversationTitle,
    isConversationAwaitingApproval,
    isConversationGenerating,
    isUntitledConversation,
  } from "$lib/components/agents/model";
  import {
    ConversationMenuItems,
    conversationHasShares,
    conversationIsAgentInitiated,
    DeleteConversationDialog,
  } from "$lib/components/agents/rows";
  import AvatarStack from "$lib/components/agents/rows/AvatarStack.svelte";
  import {
    conversationSharedWithCount,
    conversationShareEntries,
  } from "$lib/components/agents/rows/shareEntries";
  import { ShareConversationDialog } from "$lib/components/agents/sharing";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useRowInteractive } from "$lib/hooks";
  import { useAgentConversationPrefetchIntent } from "$lib/prefetches/useAgentConversationPrefetch.svelte";
  import { testIdProps } from "$lib/utils";
  import AgentChatOutcome from "./AgentChatOutcome.svelte";
  import RowStatusGlyph from "./RowStatusGlyph.svelte";
  import { recencyGroupStart } from "./recencyGroup";
  import UnreadMark from "./UnreadMark.svelte";

  interface Props {
    conversation: AgentConversationRow;
    previousConversation?: AgentConversationRow | null;
    now?: number;
    pinned?: boolean;
  }

  const { conversation, previousConversation, now = Date.now(), pinned = false }: Props = $props();

  const GROUP_LABELS: Record<RecencyGroup, () => string> = {
    today: m.agents_all_group_today,
    yesterday: m.agents_all_group_yesterday,
    thisWeek: m.agents_all_group_this_week,
    earlier: m.agents_all_group_earlier,
  };

  const auth = useAuthContext();
  const phone = useIsPhone();

  let rowElement = $state<HTMLElement | null>(null);
  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const interactive = useRowInteractive(() => rowElement);
  const prefetch = useAgentConversationPrefetchIntent(() => ({
    id: conversation.id,
    origin: conversation,
    enabled: interactive.ready,
  }));
  const readState = useConversationReadState(() => conversation);
  const muteState = useConversationMuteState(() => conversation);
  const archiveState = useConversationArchive(() => conversation);
  const copyState = useCopyConversation(() => conversation.id);
  const rename = useInlineRename(() => conversation);
  const dialogs = useConversationRowDialogs();

  const title = $derived(conversationTitle(conversation.title));
  const untitled = $derived(isUntitledConversation(conversation.title));
  const group = $derived(recencyGroupStart(conversation, previousConversation, now));
  const turn = $derived(conversationTurnState(conversation));
  const waiting = $derived(isConversationAwaitingApproval(conversation));
  const generating = $derived(isConversationGenerating(turn));
  const menuOpen = $derived(dropdownOpen || contextMenuOpen);

  const trackRow: Attachment<HTMLElement> = (node) => {
    rowElement = node;

    return () => {
      rowElement = null;
    };
  };

  const guardEditingClick = (event: MouseEvent) => {
    if (rename.isEditing) event.preventDefault();
  };
</script>

<div class="@container/agent-row">
  {#if group}
    <p
      class={cn(
        "flex h-8 items-end px-3 pb-1.5 text-xs font-medium text-muted-foreground",
        previousConversation && "h-11",
      )}
    >
      {GROUP_LABELS[group]()}
    </p>
  {/if}

  <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen>
    <DropdownContextMenu.Area shouldOpen={() => interactive.ready && !rename.isEditing}>
      {#snippet child({ props })}
        <div
          {...props}
          {@attach trackRow}
          {@attach prefetch.intent}
          class={cn(
            "group/row relative grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-0.5 rounded-lg py-2 pr-1.5 pl-3 transition-colors",
            "[--row-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_40%,theme(colors.background))]",
            "[@media(hover:hover)]:hover:bg-muted/40",
            menuOpen && "bg-muted/40",
          )}
          data-conversation-id={conversation.id}
          {...testIdProps("agentConversationRow")}
        >
          <p
            class="col-start-1 row-start-1 min-w-0 text-sm leading-5 line-clamp-2 [overflow-wrap:anywhere] @[36rem]/agent-row:line-clamp-1"
          >
            <RowStatusGlyph
              kind={conversation.conversationType}
              {waiting}
              {generating}
              failed={turn.hasError}
              class="mr-1.5"
            />
            {#if rename.isEditing}
              <input
                type="text"
                aria-label={m.common_a11y_conversation_title()}
                class="relative z-10 inline-block w-[calc(100%-1.25rem)] min-w-0 bg-transparent align-top text-sm leading-5 font-medium focus:outline-none"
                onblur={rename.commit}
                onkeydown={rename.handleKeyDown}
                bind:value={rename.draft}
                {@attach rename.selectOnMount}
              >
            {:else}
              <a
                href={resolve(`/agents/${conversation.id}`)}
                onclick={guardEditingClick}
                class={cn(
                  "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
                  readState.hasUnread ? "font-semibold" : "font-medium",
                  untitled && "text-muted-foreground",
                )}
              >
                {title}
              </a>
            {/if}
            <UnreadMark
              {readState}
              agentInitiated={conversationIsAgentInitiated(conversation)}
              class="ml-1.5"
            />
          </p>

          <AgentChatOutcome {conversation} {waiting} {generating} class="col-start-1 row-start-2" />

          <div
            class="col-start-2 row-span-2 row-start-1 flex items-center justify-end gap-2 text-xs leading-5 text-muted-foreground"
          >
            {#if pinned}
              <Pin class="size-3 shrink-0" aria-label={m.agents_pinned()} />
            {/if}
            {#if muteState.isMuted}
              <BellOff
                class="size-3.5 shrink-0"
                aria-label={m.common_status_notifications_muted()}
              />
            {/if}
            {#if conversationHasShares(conversation)}
              <AvatarStack
                entries={conversationShareEntries(conversation)}
                sharedWithCount={conversationSharedWithCount(conversation)}
              />
            {/if}
            <Timestamp
              time={conversation.lastMessageAt}
              format="compact"
              live={interactive.ready}
              size="xs"
              class={cn(
                "min-w-6 text-end text-xs tabular-nums",
                readState.hasUnread && "font-medium text-foreground",
              )}
            />
          </div>

          <span class="col-start-3 row-span-2 row-start-1 flex items-center">
            <DropdownContextMenu.Button>
              {#snippet child({ props: triggerProps })}
                <Button
                  {...triggerProps}
                  variant="ghost"
                  size="icon"
                  disabled={!interactive.ready}
                  aria-label={m.common_a11y_conversation_actions()}
                  class="relative z-10 size-7 shrink-0 rounded-full text-muted-foreground transition-colors hover:text-foreground data-[state=open]:text-foreground [&_svg]:size-4 [@media(hover:hover)]:group-hover/row:text-foreground/80 [@media(pointer:coarse)]:size-9"
                >
                  <Ellipsis />
                </Button>
              {/snippet}
            </DropdownContextMenu.Button>
          </span>
        </div>
      {/snippet}
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.common_a11y_conversation_actions()}
      onCloseAutoFocus={(event) => {
        if (!phone.current) rename.handleMenuCloseAutoFocus(event);
      }}
    >
      <ConversationMenuItems
        conversationId={conversation.id}
        conversationType={conversation.conversationType}
        canRename={!untitled}
        isOwner={conversation.memberId === auth.memberId}
        {readState}
        {muteState}
        {archiveState}
        onRename={rename.request}
        onDelete={dialogs.requestDelete}
        onShare={dialogs.requestShare}
        onCopy={() => void copyState.copy()}
      />
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>

  {#if dialogs.deleteMounted}
    <DeleteConversationDialog conversationId={conversation.id} bind:open={dialogs.deleteOpen} />
  {/if}

  {#if dialogs.shareMounted}
    <ShareConversationDialog conversationId={conversation.id} bind:open={dialogs.shareOpen} />
  {/if}
</div>
