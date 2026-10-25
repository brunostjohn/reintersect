<script lang="ts">
  import "$lib/components/ui/sidebar/sidebarNames.css";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pin from "@lucide/svelte/icons/pin";
  import UsersRound from "@lucide/svelte/icons/users-round";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu, IsPhone, Sidebar } from "@reintersect/ui";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import { goto } from "$app/navigation";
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
    AgentAvatar,
    ConversationMenuItems,
    ConversationStatusIcon,
    DeleteConversationDialog,
    UnreadDot,
  } from "$lib/components/agents/rows";
  import { conversationIsAgentInitiated } from "$lib/components/agents/rows/agentInitiated";
  import { conversationHasShares } from "$lib/components/agents/rows/shareEntries";
  import { ShareConversationDialog } from "$lib/components/agents/sharing";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { getActiveConversationId } from "$lib/components/ui/sidebar/agents/activeConversation";
  import SidebarOpenInNewTabItem from "$lib/components/ui/sidebar/SidebarOpenInNewTabItem.svelte";
  import { useAgentConversationPrefetchIntent } from "$lib/prefetches/useAgentConversationPrefetch.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLLIElement> {
    agent: NonNullable<
      QueryResultType<typeof queries.ai.sidebarConversations>[number]["conversation"]
    >;
    pinned?: boolean;
  }

  const { agent, pinned = false, class: className, ...rest }: Props = $props();

  const sidebar = Sidebar.useSidebar();
  const phone = new IsPhone();
  const auth = useAuthContext();

  const readState = useConversationReadState(() => agent);
  const muteState = useConversationMuteState(() => agent);
  const archiveState = useConversationArchive(() => agent, {
    isOpen: () => isActiveConversation,
  });
  const copyState = useCopyConversation(() => agent.id);
  const rename = useInlineRename(() => ({ id: agent.id, title: agent.title }));
  const dialogs = useConversationRowDialogs();
  const prefetch = useAgentConversationPrefetchIntent(() => ({ id: agent.id, origin: agent }));

  const href = $derived(resolve(`/agents/${agent.id}`));
  const isActiveConversation = $derived(getActiveConversationId() === agent.id);
  const isOwner = $derived(agent.memberId === auth.memberId);
  const isShared = $derived(!isOwner || conversationHasShares(agent));
  const canRename = $derived(!isUntitledConversation(agent.title));
  const turn = $derived(conversationTurnState(agent));
  const isWaiting = $derived(isConversationAwaitingApproval(agent));
  const isGenerating = $derived(isConversationGenerating(turn));
  const isAgentInitiated = $derived(conversationIsAgentInitiated(agent));

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const handleDeleted = () => {
    if (isActiveConversation) void goto(resolve("/agents"));
  };
</script>

{#snippet agentAvatar()}
  <span class="flex size-4 shrink-0 items-center justify-center">
    <AgentAvatar conversationId={agent.id} class="size-5" />
  </span>
{/snippet}

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area shouldOpen={() => !rename.isEditing}>
    <Sidebar.MenuItem
      {...rest}
      class={cn("group/agent", className)}
      data-sidebar-name-row
      data-sidebar-activity={`agent:${agent.id}`}
      data-sidebar-unread={!muteState.isMuted && readState.hasUnread &&
        (isAgentInitiated || readState.unreadVariant === "self")}
      data-sidebar-ambient={!muteState.isMuted && readState.hasUnread &&
        !isAgentInitiated && readState.unreadVariant === "other"}
    >
      {#if rename.isEditing}
        <Sidebar.MenuButton
          isActive={isActiveConversation}
          class="desktop:data-[active=true]:bg-muted-foreground/25"
        >
          {#snippet child({ props })}
            <div {...props}>
              {@render agentAvatar()}
              <input
                type="text"
                aria-label={m.common_a11y_conversation_title()}
                class="min-w-0 flex-1 bg-transparent focus:outline-none"
                class:font-medium={readState.hasUnread}
                onblur={rename.commit}
                onkeydown={rename.handleKeyDown}
                bind:value={rename.draft}
                {@attach rename.selectOnMount}
              >
            </div>
          {/snippet}
        </Sidebar.MenuButton>
      {:else}
        <Sidebar.MenuButton
          isActive={isActiveConversation}
          {...testIdProps("agentButton")}
          class="group-hover/menu-item:bg-sidebar-accent group-hover/menu-item:text-sidebar-accent-foreground desktop:data-[active=true]:bg-muted-foreground/25"
        >
          {#snippet child({ props })}
            <a
              {href}
              {...props}
              class={cn(props.class as string | undefined, "sidebar-name-link")}
              {@attach prefetch.intent}
              onclick={closeMobileSidebar}
            >
              {@render agentAvatar()}
              <span class="flex min-w-0 flex-1 items-center gap-1.5">
                <span
                  class="sidebar-name-title min-w-0 flex-1 overflow-hidden whitespace-nowrap"
                  class:font-medium={readState.hasUnread}
                  >{conversationTitle(agent.title)}</span
                >
                {#if isShared}
                  <UsersRound
                    class="size-3.5 shrink-0 text-muted-foreground"
                    aria-label={isOwner ? m.sidebar_agents_shared_chat() : m.sidebar_agents_shared_with_you()}
                  />
                {/if}
                {#if pinned}
                  <span class="flex shrink-0" title={m.agents_pinned()}>
                    <Pin
                      class="size-3 shrink-0 text-muted-foreground"
                      aria-label={m.agents_pinned()}
                    />
                  </span>
                {/if}
              </span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
        {#if readState.hasUnread || isWaiting || isGenerating || turn.hasError || muteState.isMuted}
          <Sidebar.MenuBadge class="gap-1">
            {#if muteState.isMuted}
              <BellOff
                class="text-muted-foreground size-3.5"
                aria-label={m.common_status_notifications_muted()}
              />
            {/if}

            <ConversationStatusIcon
              {isWaiting}
              {isGenerating}
              hasError={turn.hasError}
              class="size-3.5"
            />
            {#if readState.hasUnread}
              <UnreadDot
                {readState}
                accent={isAgentInitiated}
                selfClass="size-2 rounded-full bg-brand-500"
              />
            {/if}
          </Sidebar.MenuBadge>
        {/if}
        <div>
          <DropdownContextMenu.Button>
            {#snippet child({ props: dropdownProps })}
              <Sidebar.MenuAction
                class="rounded-md text-muted-foreground transition-colors hover:bg-sidebar-foreground/15 hover:text-sidebar-foreground focus-visible:bg-sidebar-foreground/15 focus-visible:text-sidebar-foreground"
                showOnHover
                aria-label={m.common_a11y_conversation_actions()}
                {...dropdownProps}
              >
                <Ellipsis />
              </Sidebar.MenuAction>
            {/snippet}
          </DropdownContextMenu.Button>
        </div>
      {/if}
    </Sidebar.MenuItem>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.common_a11y_conversation_actions()}
    onCloseAutoFocus={(event) => { if (!phone.current) rename.handleMenuCloseAutoFocus(event); }}
  >
    <SidebarOpenInNewTabItem {href} />
    <ConversationMenuItems
      conversationId={agent.id}
      conversationType={agent.conversationType}
      {canRename}
      {isOwner}
      {readState}
      {muteState}
      {archiveState}
      onRename={rename.request}
      onDelete={dialogs.requestDelete}
      onShare={dialogs.requestShare}
      onCopy={() => void copyState.copy()}
      movablePin={pinned}
    />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

{#if dialogs.deleteMounted}
  <DeleteConversationDialog
    conversationId={agent.id}
    bind:open={dialogs.deleteOpen}
    onDeleted={handleDeleted}
  />
{/if}

{#if dialogs.shareMounted}
  <ShareConversationDialog
    conversationId={agent.id}
    bind:open={dialogs.shareOpen}
    onLeft={handleDeleted}
  />
{/if}
