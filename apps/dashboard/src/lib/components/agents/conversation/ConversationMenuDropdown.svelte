<script lang="ts">
  import type { useInlineEdit } from "$lib/components/agents/hooks";
  import type { ConversationCore } from "./conversationCore.svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, mergeProps, Tooltip } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import {
    useConversationArchive,
    useConversationMuteState,
    useConversationReadState,
    useConversationRowDialogs,
    useCopyConversation,
  } from "$lib/components/agents/hooks";
  import { isUntitledConversation } from "$lib/components/agents/model";
  import { ConversationMenuItems, DeleteConversationDialog } from "$lib/components/agents/rows";
  import { SharedAccessDialog } from "$lib/components/agents/sharing";
  import { useAuthContext } from "$lib/components/authGuard/context";

  interface Props {
    conversation: NonNullable<ConversationCore["convo"]["current"]>;
    rename: ReturnType<typeof useInlineEdit>;
    withShare: boolean;
    class: string;
  }

  const { conversation, rename, withShare, class: className }: Props = $props();

  const auth = useAuthContext();

  const readState = useConversationReadState(() => conversation);
  const muteState = useConversationMuteState(() => conversation);
  const archiveState = useConversationArchive(() => conversation, { isOpen: () => true });
  const copyState = useCopyConversation(() => conversation.id);
  const dialogs = useConversationRowDialogs();

  const isOwner = $derived(conversation.memberId === auth.memberId);
  const canRename = $derived(!isUntitledConversation(conversation.title));

  const leaveConversation = () => {
    void goto(resolve("/agents"));
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props: dropdownProps })}
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger id={dropdownProps.id}>
            {#snippet child({ props: tooltipProps })}
              <Button
                {...mergeProps(tooltipProps, dropdownProps)}
                variant="ghost"
                aria-label={m.common_a11y_conversation_actions()}
                class={className}
              >
                <Ellipsis class="size-4" />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>{m.common_a11y_conversation_actions()}</Tooltip.Content>
        </Tooltip.Root>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.common_a11y_conversation_actions()}
    dropdownAlign="end"
    dropdownSideOffset={6}
    onCloseAutoFocus={rename.handleMenuCloseAutoFocus}
  >
    <ConversationMenuItems
      conversationId={conversation.id}
      conversationType={conversation.conversationType}
      {canRename}
      {isOwner}
      {readState}
      {muteState}
      {archiveState}
      onRename={rename.request}
      onDelete={dialogs.requestDelete}
      onShare={withShare ? dialogs.requestShare : undefined}
      onCopy={() => void copyState.copy()}
    />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

{#if dialogs.deleteMounted}
  <DeleteConversationDialog
    conversationId={conversation.id}
    bind:open={dialogs.deleteOpen}
    onDeleted={leaveConversation}
  />
{/if}

{#if dialogs.shareMounted}
  <SharedAccessDialog
    conversationId={conversation.id}
    bind:open={dialogs.shareOpen}
    onLeft={leaveConversation}
  />
{/if}
