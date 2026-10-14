<script lang="ts">
  import type { ChatAnchorRow } from "$lib/components/circleChat/types";
  import LinkIcon from "@lucide/svelte/icons/link";
  import PanelRightOpen from "@lucide/svelte/icons/panel-right-open";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import CopyTextMenuItem from "$lib/components/teams/CopyTextMenuItem.svelte";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import { copyConversationLink } from "./chatRowActions";

  interface Props {
    row: ChatAnchorRow;
    onCloseAutoFocus?: (event: Event) => void;
  }

  const { row, onCloseAutoFocus }: Props = $props();

  const phone = new IsPhone();
  const interaction = useChatInteraction();

  const conversationId = $derived(row.conversation.conversationId);
</script>

<DropdownContextMenu.Content
  mobileAccessibleLabel={m.circle_chat_stream_actions_label()}
  onCloseAutoFocus={(event) => {
    if (onCloseAutoFocus) return onCloseAutoFocus(event);
    if (!phone.current) event.preventDefault();
  }}
>
  <RichContentContextMenuItems />

  <DropdownContextMenu.Item
    closeOnSelect
    onSelect={() => interaction.openConversation(conversationId, "anchor")}
  >
    <PanelRightOpen class="mr-2 size-4" />
    {m.circle_chat_stream_action_open_conversation()}
  </DropdownContextMenu.Item>

  {#if row.opening}
    <CopyTextMenuItem content={row.opening} source="post" />
  {/if}

  <DropdownContextMenu.Item
    closeOnSelect
    onSelect={() => copyConversationLink({ teamSlug: interaction.teamSlug, postId: conversationId })}
  >
    <LinkIcon class="mr-2 size-4" />
    {m.common_actions_copy_link()}
  </DropdownContextMenu.Item>
</DropdownContextMenu.Content>
