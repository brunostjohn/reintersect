<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { Attachment } from "svelte/attachments";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { DropdownContextMenu, Sidebar } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import AgentAvatar from "$lib/components/agents/AgentAvatar.svelte";
  import ConversationMenuItems from "$lib/components/agents/ConversationMenuItems.svelte";
  import ConversationStatusIcon from "$lib/components/agents/ConversationStatusIcon.svelte";
  import DeleteConversationDialog from "$lib/components/agents/DeleteConversationDialog.svelte";
  import { isConversationGenerating } from "$lib/components/agents/generationStatus.svelte";
  import ShareConversationDialog from "$lib/components/agents/sharing/ShareConversationDialog.svelte";
  import { useConversationMuteState } from "$lib/components/agents/useConversationMuteState.svelte";
  import { useConversationReadState } from "$lib/components/agents/useConversationReadState.svelte";
  import { useCopyConversation } from "$lib/components/agents/useCopyConversation.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { getActiveConversationId } from "$lib/components/ui/sidebar/agents/activeConversation";
  import { testIdProps } from "$lib/utils";

  interface Props {
    agent: QueryResultType<typeof queries.ai.conversations>[number];
  }

  const { agent }: Props = $props();

  const sidebar = Sidebar.useSidebar();
  const z = useZero();
  const auth = useAuthContext();

  let isEditing = $state(false);
  let pendingRename = $state(false);
  let draft = $state("");
  let deleteDialogMounted = $state(false);
  let deleteDialogOpen = $state(false);
  let shareDialogMounted = $state(false);
  let shareDialogOpen = $state(false);

  const readState = useConversationReadState(() => agent);
  const muteState = useConversationMuteState(() => agent);
  const copyState = useCopyConversation(() => agent.id);

  const isActiveConversation = $derived(getActiveConversationId() === agent.id);
  const isOwner = $derived(agent.memberId === auth.memberId);
  const canRename = $derived(!!agent.title && agent.title !== "New Chat");
  const isGenerating = $derived(isConversationGenerating(agent));

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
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

  const handleDeleted = () => {
    if (isActiveConversation) void goto(resolve("/agents"));
  };

  const handleMenuCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    if (!pendingRename) return;

    pendingRename = false;
    draft = agent.title ?? "";
    isEditing = true;
  };

  const selectOnMount: Attachment<HTMLInputElement> = (node) => {
    node.focus();
    node.select();
  };

  const commitRename = () => {
    if (!isEditing) return;
    isEditing = false;

    const title = draft.trim();
    if (!title || title === agent.title) return;

    z.mutate(mutators.ai.conversationTitle({ id: agent.id, title }));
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

{#snippet agentAvatar()}
  <AgentAvatar
    conversationId={agent.id}
    {isGenerating}
    class="size-6 shrink-0 relative -left-1.5"
  />
{/snippet}

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area shouldOpen={() => !isEditing}>
    <Sidebar.MenuItem class="group/agent">
      {#if isEditing}
        <Sidebar.MenuButton
          isActive={isActiveConversation}
          class="desktop:data-[active=true]:bg-muted-foreground/25"
        >
          {#snippet child({ props })}
            <div {...props}>
              {@render agentAvatar()}
              <input
                type="text"
                aria-label="Conversation title"
                class="min-w-0 flex-1 bg-transparent focus:outline-none relative -left-2"
                class:font-medium={readState.hasUnread}
                onblur={commitRename}
                onkeydown={handleKeyDown}
                bind:value={draft}
                {@attach selectOnMount}
              >
            </div>
          {/snippet}
        </Sidebar.MenuButton>
      {:else}
        <Sidebar.MenuButton
          isActive={isActiveConversation}
          {...testIdProps("agentButton")}
          class="desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
        >
          {#snippet child({ props })}
            <a
              href={resolve(`/agents/${agent.id}`)}
              {...props}
              data-sveltekit-preload-code="viewport"
              onclick={closeMobileSidebar}
            >
              {@render agentAvatar()}
              <p class="truncate relative -left-2" class:font-medium={readState.hasUnread}>
                {agent.title ?? "New Chat"}
              </p>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
        {#if readState.hasUnread || isGenerating || agent.hasError || muteState.isMuted}
          <Sidebar.MenuBadge class="gap-1 transition-opacity group-hover/menu-item:lg:opacity-0">
            {#if muteState.isMuted}
              <BellOff class="text-muted-foreground size-3.5" aria-label="Notifications muted" />
            {/if}

            <ConversationStatusIcon {isGenerating} hasError={agent.hasError} class="size-3.5" />
            {#if readState.hasUnread}
              {#if readState.unreadVariant === "other"}
                <span
                  class="size-2 rounded-full bg-white ring-1 ring-foreground/30 dark:ring-white/40"
                >
                  <span class="sr-only">Unread response from a teammate</span>
                </span>
              {:else}
                <span class="size-2 rounded-full bg-brand-500">
                  <span class="sr-only">Unread response</span>
                </span>
              {/if}
            {/if}
          </Sidebar.MenuBadge>
        {/if}
        <div class="max-lg:hidden">
          <DropdownContextMenu.Button>
            {#snippet child({ props: dropdownProps })}
              <Sidebar.MenuAction showOnHover aria-label="Conversation actions" {...dropdownProps}>
                <Ellipsis />
              </Sidebar.MenuAction>
            {/snippet}
          </DropdownContextMenu.Button>
        </div>
      {/if}
    </Sidebar.MenuItem>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content onCloseAutoFocus={handleMenuCloseAutoFocus}>
    <ConversationMenuItems
      conversationId={agent.id}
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
  <DeleteConversationDialog
    conversationId={agent.id}
    bind:open={deleteDialogOpen}
    onDeleted={handleDeleted}
  />
{/if}

{#if shareDialogMounted}
  <ShareConversationDialog
    conversationId={agent.id}
    bind:open={shareDialogOpen}
    onLeft={handleDeleted}
  />
{/if}
