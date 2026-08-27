<script module lang="ts">
  const prefetchedConversationIds = new Set<string>();
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { Attachment } from "svelte/attachments";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button, cn, DropdownContextMenu, mergeProps, Timestamp } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { resolve } from "$app/paths";
  import AgentAvatar from "$lib/components/agents/AgentAvatar.svelte";
  import AvatarStack from "$lib/components/agents/AvatarStack.svelte";
  import ConversationMenuItems from "$lib/components/agents/ConversationMenuItems.svelte";
  import ConversationStatusIcon from "$lib/components/agents/ConversationStatusIcon.svelte";
  import {
    formatAgentModelName,
    formatMessageCount,
    formatReasoningEffort,
    providerIconFor,
  } from "$lib/components/agents/conversationMeta";
  import DeleteConversationDialog from "$lib/components/agents/DeleteConversationDialog.svelte";
  import { isConversationGenerating } from "$lib/components/agents/generationStatus.svelte";
  import {
    conversationHasShares,
    conversationSharedWithCount,
    conversationShareEntries,
  } from "$lib/components/agents/shareEntries";
  import ShareConversationDialog from "$lib/components/agents/sharing/ShareConversationDialog.svelte";
  import { useConversationMuteState } from "$lib/components/agents/useConversationMuteState.svelte";
  import { useConversationReadState } from "$lib/components/agents/useConversationReadState.svelte";
  import { useCopyConversation } from "$lib/components/agents/useCopyConversation.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { getDayGroupLabel, getDayKey } from "$lib/components/dateGrouping";
  import { useRowInteractive } from "$lib/hooks";
  import AgentConversationPrefetches from "$lib/prefetches/AgentConversationPrefetches.svelte";
  import { testIdProps } from "$lib/utils";

  type AgentConversationRowType = QueryResultType<typeof queries.ai.conversations>[number];

  interface Props {
    conversation: AgentConversationRowType;
    previousConversation?: AgentConversationRowType | null;
  }

  const { conversation, previousConversation }: Props = $props();

  const z = useZero();
  const auth = useAuthContext();

  let rowElement = $state<HTMLAnchorElement>();
  let isEditing = $state(false);
  let pendingRename = $state(false);
  let draft = $state("");
  let prefetchArmed = $state(false);
  let deleteDialogMounted = $state(false);
  let deleteDialogOpen = $state(false);
  let shareDialogMounted = $state(false);
  let shareDialogOpen = $state(false);

  const interactive = useRowInteractive(() => rowElement ?? null);
  const readState = useConversationReadState(() => conversation);
  const muteState = useConversationMuteState(() => conversation);
  const copyState = useCopyConversation(() => conversation.id);

  const latchPrefetch = () => {
    if (!interactive.ready || prefetchedConversationIds.has(conversation.id)) return;

    prefetchedConversationIds.add(conversation.id);
    prefetchArmed = true;
  };

  const title = $derived(conversation.title ?? "New Chat");
  const canRename = $derived(!!conversation.title && conversation.title !== "New Chat");
  const isOwner = $derived(conversation.memberId === auth.memberId);
  const hasShares = $derived(conversationHasShares(conversation));
  const shareEntries = $derived(hasShares ? conversationShareEntries(conversation) : []);

  const currentDayKey = $derived(getDayKey(conversation.lastMessageAt));
  const previousDayKey = $derived(
    previousConversation ? getDayKey(previousConversation.lastMessageAt) : undefined,
  );
  const dayGroupLabel = $derived.by(() => {
    if (previousConversation === null) return undefined;
    if (previousDayKey === currentDayKey) return undefined;

    return getDayGroupLabel(currentDayKey, conversation.lastMessageAt);
  });

  const isGenerating = $derived(isConversationGenerating(conversation));

  const ProviderIcon = $derived(providerIconFor(conversation.modelProvider));
  const modelName = $derived(formatAgentModelName(conversation.modelId));
  const effortLabel = $derived(formatReasoningEffort(conversation.reasoningEffort));
  const messageCountLabel = $derived(formatMessageCount(conversation.messageCount));

  const metaChipClass =
    "flex shrink-0 items-center gap-1 rounded border border-muted-foreground/20 px-1.5 py-0.5 text-[11px] leading-none";

  const guardEditingClick = (event: MouseEvent) => {
    if (isEditing) event.preventDefault();
  };

  const requestRename = () => {
    pendingRename = true;
  };

  const requestDelete = () => {
    deleteDialogMounted = true;
    deleteDialogOpen = true;
  };

  const requestShare = () => {
    shareDialogMounted = true;
    shareDialogOpen = true;
  };

  const handleMenuCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    if (!pendingRename) return;

    pendingRename = false;
    draft = conversation.title ?? "";
    isEditing = true;
  };

  const selectOnMount: Attachment<HTMLInputElement> = (node) => {
    node.focus();
    node.select();
  };

  const commitRename = () => {
    if (!isEditing) return;
    isEditing = false;

    const nextTitle = draft.trim();
    if (!nextTitle || nextTitle === conversation.title) return;

    z.mutate(mutators.ai.conversationTitle({ id: conversation.id, title: nextTitle }));
  };

  const cancelRename = () => {
    isEditing = false;
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitRename();
    }

    if (event.key === "Escape") {
      event.preventDefault();
      cancelRename();
    }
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
    <div
      class={cn(
        "flex items-center border-b bg-muted/30 px-4 py-2",
        previousConversation && "border-t",
      )}
    >
      <p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {dayGroupLabel}
      </p>
    </div>
  {/if}

  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area shouldOpen={() => interactive.ready && !isEditing}>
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
            {#if isEditing}
              <input
                type="text"
                aria-label="Conversation title"
                class={cn(
                  "w-full min-w-0 bg-transparent text-sm font-medium focus:outline-none",
                  readState.hasUnread && "font-semibold",
                )}
                onblur={commitRename}
                onkeydown={handleKeyDown}
                bind:value={draft}
                {@attach selectOnMount}
              >
            {:else}
              <p class={cn("truncate text-sm font-medium", readState.hasUnread && "font-semibold")}>
                {title}
              </p>
            {/if}
            {#if ProviderIcon || modelName || effortLabel || messageCountLabel}
              <div
                class="mt-1 flex min-w-0 items-center gap-1 overflow-hidden text-muted-foreground"
              >
                {#if ProviderIcon || modelName}
                  <span class={cn(metaChipClass, "min-w-0 shrink")}>
                    {#if ProviderIcon}
                      <ProviderIcon class="size-3 shrink-0" />
                    {/if}
                    {#if modelName}
                      <span class="truncate">{modelName}</span>
                    {/if}
                  </span>
                {/if}
                {#if effortLabel}
                  <span class={metaChipClass}>{effortLabel}</span>
                {/if}
                {#if messageCountLabel}
                  <span class={cn(metaChipClass, "min-w-0 shrink")}>
                    <span class="truncate">{messageCountLabel}</span>
                  </span>
                {/if}
              </div>
            {/if}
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
              {#if readState.unreadVariant === "other"}
                <span
                  class="size-2 rounded-full bg-white ring-1 ring-foreground/30 dark:ring-white/40"
                >
                  <span class="sr-only">Unread response from a teammate</span>
                </span>
              {:else}
                <span class="size-2 rounded-full bg-brand-600 dark:bg-brand-300">
                  <span class="sr-only">Unread response</span>
                </span>
              {/if}
            {/if}
            <Timestamp
              variant="timeOfDay"
              time={conversation.lastMessageAt}
              live={interactive.ready}
              size="xs"
              class={cn(
                "shrink-0 tabular-nums",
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
    <DropdownContextMenu.Content onCloseAutoFocus={handleMenuCloseAutoFocus}>
      <ConversationMenuItems
        conversationId={conversation.id}
        {canRename}
        {isOwner}
        {readState}
        {muteState}
        onRename={requestRename}
        onDelete={requestDelete}
        onShare={requestShare}
        onCopy={() => void copyState.copy()}
      />
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>

  {#if deleteDialogMounted}
    <DeleteConversationDialog conversationId={conversation.id} bind:open={deleteDialogOpen} />
  {/if}

  {#if shareDialogMounted}
    <ShareConversationDialog conversationId={conversation.id} bind:open={shareDialogOpen} />
  {/if}
</div>
