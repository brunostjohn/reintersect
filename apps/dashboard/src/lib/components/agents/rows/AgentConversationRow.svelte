<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button, cn, DropdownContextMenu, mergeProps, Timestamp } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import {
    useConversationMuteState,
    useConversationReadState,
    useConversationRowDialogs,
    useCopyConversation,
    useInlineRename,
  } from "$lib/components/agents/hooks";
  import { isConversationGenerating } from "$lib/components/agents/model";
  import { ShareConversationDialog } from "$lib/components/agents/sharing";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useRowInteractive } from "$lib/hooks";
  import AgentConversationPrefetches from "$lib/prefetches/AgentConversationPrefetches.svelte";
  import { testIdProps } from "$lib/utils";
  import AgentAvatar from "./AgentAvatar.svelte";
  import AgentConversationRowDayHeader from "./AgentConversationRowDayHeader.svelte";
  import AgentConversationRowMeta from "./AgentConversationRowMeta.svelte";
  import AvatarStack from "./AvatarStack.svelte";
  import ConversationMenuItems from "./ConversationMenuItems.svelte";
  import ConversationStatusIcon from "./ConversationStatusIcon.svelte";
  import { conversationDayGroupLabel } from "./conversationDayGroup";
  import DeleteConversationDialog from "./DeleteConversationDialog.svelte";
  import { claimConversationPrefetch } from "./rowPrefetch";
  import {
    conversationHasShares,
    conversationSharedWithCount,
    conversationShareEntries,
  } from "./shareEntries";
  import UnreadDot from "./UnreadDot.svelte";

  type AgentConversationRowType = QueryResultType<typeof queries.ai.conversations>[number];

  interface Props {
    conversation: AgentConversationRowType;
    previousConversation?: AgentConversationRowType | null;
  }

  const { conversation, previousConversation }: Props = $props();

  const auth = useAuthContext();

  let rowElement = $state<HTMLAnchorElement>();
  let prefetchArmed = $state(false);

  const interactive = useRowInteractive(() => rowElement ?? null);
  const readState = useConversationReadState(() => conversation);
  const muteState = useConversationMuteState(() => conversation);
  const copyState = useCopyConversation(() => conversation.id);
  const rename = useInlineRename(() => conversation);
  const dialogs = useConversationRowDialogs();

  const latchPrefetch = () => {
    if (!interactive.ready) return;
    if (!claimConversationPrefetch(conversation.id)) return;

    prefetchArmed = true;
  };

  const title = $derived(conversation.title ?? "New Chat");
  const canRename = $derived(!!conversation.title && conversation.title !== "New Chat");
  const isOwner = $derived(conversation.memberId === auth.memberId);
  const hasShares = $derived(conversationHasShares(conversation));
  const shareEntries = $derived(hasShares ? conversationShareEntries(conversation) : []);

  const dayGroupLabel = $derived(conversationDayGroupLabel(conversation, previousConversation));

  const isGenerating = $derived(isConversationGenerating(conversation));

  const guardEditingClick = (event: MouseEvent) => {
    if (rename.isEditing) event.preventDefault();
  };
</script>

{#snippet actionsButton(triggerProps: Record<string, unknown>)}
  <Button
    {...mergeProps(triggerProps, {
      onclick: (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
      },
    })}
    variant="ghost"
    size="icon"
    disabled={!interactive.ready}
    aria-label="Conversation actions"
    class="size-8 shrink-0 rounded-full"
  >
    <Ellipsis class="size-4" />
  </Button>
{/snippet}

{#if prefetchArmed}
  <AgentConversationPrefetches id={conversation.id} />
{/if}

<div>
  {#if dayGroupLabel}
    <AgentConversationRowDayHeader
      label={dayGroupLabel}
      hasPreviousConversation={!!previousConversation}
    />
  {/if}

  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area shouldOpen={() => interactive.ready && !rename.isEditing}>
      {#snippet child({ props })}
        <a
          {...mergeProps(props, {
            onclick: guardEditingClick,
            onpointerenter: latchPrefetch,
            onfocusin: latchPrefetch,
          })}
          bind:this={rowElement}
          href={resolve(`/agents/${conversation.id}`)}
          class={cn(
            "group/row group/agent flex h-14 items-center gap-3 px-4 transition-colors",
            "[@media(hover:hover){&:hover}]:bg-muted",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            !dayGroupLabel && previousConversation && "border-t",
          )}
          {...testIdProps("agentConversationRow")}
        >
          <AgentAvatar conversationId={conversation.id} {isGenerating} class="size-8 shrink-0" />

          <div class="min-w-0 flex-1">
            {#if rename.isEditing}
              <input
                type="text"
                aria-label="Conversation title"
                class={cn(
                  "w-full min-w-0 bg-transparent text-sm font-medium focus:outline-none",
                  readState.hasUnread && "font-semibold",
                )}
                onblur={rename.commit}
                onkeydown={rename.handleKeyDown}
                bind:value={rename.draft}
                {@attach rename.selectOnMount}
              >
            {:else}
              <p class={cn("truncate text-sm font-medium", readState.hasUnread && "font-semibold")}>
                {title}
              </p>
            {/if}
            <AgentConversationRowMeta {conversation} />
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            {#if hasShares}
              <AvatarStack
                entries={shareEntries}
                sharedWithCount={conversationSharedWithCount(conversation)}
                class="mr-0.5"
              />
            {/if}
            {#if muteState.isMuted}
              <BellOff class="text-muted-foreground size-3.5" aria-label="Notifications muted" />
            {/if}
            {#if isGenerating}
              <span class="sr-only">Responding</span>
            {/if}
            <ConversationStatusIcon
              {isGenerating}
              hasError={conversation.hasError}
              class={cn("size-3.5", isGenerating && "text-brand-600 dark:text-brand-300")}
            />
            {#if readState.hasUnread}
              <UnreadDot
                {readState}
                selfClass="size-2 rounded-full bg-brand-600 dark:bg-brand-300"
              />
            {/if}
            <Timestamp
              variant="timeOfDay"
              time={conversation.lastMessageAt}
              live={interactive.ready}
              size="xs"
              class={cn(
                "w-[4.75rem] shrink-0 text-right tabular-nums",
                readState.hasUnread && "font-medium text-foreground",
              )}
            />

            <DropdownContextMenu.Button>
              {#snippet child({ props })}
                {@render actionsButton(props)}
              {/snippet}
            </DropdownContextMenu.Button>
          </div>
        </a>
      {/snippet}
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content onCloseAutoFocus={rename.handleMenuCloseAutoFocus}>
      <ConversationMenuItems
        conversationId={conversation.id}
        {canRename}
        {isOwner}
        {readState}
        {muteState}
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
