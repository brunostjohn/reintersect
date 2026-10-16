<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import LinkIcon from "@lucide/svelte/icons/link";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import PanelRightOpen from "@lucide/svelte/icons/panel-right-open";
  import Pencil from "@lucide/svelte/icons/pencil";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import Trash from "@lucide/svelte/icons/trash";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import IntegrationMessageActionItems from "$lib/components/editor/integrations/IntegrationMessageActionItems.svelte";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import CopyTextMenuItem from "$lib/components/teams/CopyTextMenuItem.svelte";
  import { useChatAppActions } from "./chatAppActions";
  import { useChatInteraction } from "./chatInteraction.svelte";

  interface Props {
    content: JSONContent | null;
    row: ChatMessageRow;
    onReply: () => void;
    onCopyLink: () => void;
    onEdit: () => void;
    onDelete: () => void;
    onOpenConversation?: () => void;
    onShowInChat?: () => void;
    onCloseAutoFocus?: (event: Event) => void;
    conversationActions?: Snippet;
  }

  const {
    content,
    row,
    onReply,
    onCopyLink,
    onEdit,
    onDelete,
    onOpenConversation,
    onShowInChat,
    onCloseAutoFocus,
    conversationActions,
  }: Props = $props();

  const phone = new IsPhone();
  const interaction = useChatInteraction();
  const { surface } = interaction;
  const permissions = surface.usePermissions();
  const runAppAction = useChatAppActions();

  const canEdit = $derived(permissions.canEdit(row));
  const canDelete = $derived(permissions.canDelete(row));
</script>

<DropdownContextMenu.Content
  mobileAccessibleLabel={m.circle_chat_stream_actions_label()}
  onCloseAutoFocus={(event) => {
    if (onCloseAutoFocus) return onCloseAutoFocus(event);
    if (!phone.current) event.preventDefault();
  }}
>
  <RichContentContextMenuItems />

  {#if permissions.canWrite}
    <DropdownContextMenu.Item onlyContextMenu={!canEdit} closeOnSelect onSelect={onReply}>
      <ReplyIcon class="mr-2 size-4" />
      {m.common_actions_reply()}
    </DropdownContextMenu.Item>
  {/if}

  {#if onShowInChat}
    <DropdownContextMenu.Item closeOnSelect onSelect={onShowInChat}>
      <MessageSquareText class="mr-2 size-4" />
      {m.circle_chat_stream_action_show_in_chat()}
    </DropdownContextMenu.Item>
  {/if}

  {#if onOpenConversation}
    <DropdownContextMenu.Item closeOnSelect onSelect={onOpenConversation}>
      <PanelRightOpen class="mr-2 size-4" />
      {m.circle_chat_stream_action_open_conversation()}
    </DropdownContextMenu.Item>
  {/if}

  {#if content}
    <CopyTextMenuItem {content} source="reply" />
  {/if}

  <DropdownContextMenu.Item closeOnSelect onSelect={onCopyLink}>
    <LinkIcon class="mr-2 size-4" />
    {m.common_actions_copy_link()}
  </DropdownContextMenu.Item>

  {#if conversationActions && permissions.canWrite}
    <DropdownContextMenu.Separator />
    {@render conversationActions()}
  {/if}

  {#if surface.extraMenuItems}
    {@render surface.extraMenuItems(row, surface)}
  {/if}

  <IntegrationMessageActionItems
    messageId={row.messageId}
    teamSlug={surface.kind === "circle" ? interaction.teamSlug : undefined}
    writable={permissions.canWrite}
    onRun={(action) =>
      runAppAction({
        installId: action.installId,
        actionId: action.actionId,
        appName: action.appName,
        messageId: row.messageId,
      })}
  />

  {#if canEdit || canDelete}
    <DropdownContextMenu.Separator />
  {/if}

  {#if canEdit}
    <DropdownContextMenu.Item closeOnSelect onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      {m.common_actions_edit()}
    </DropdownContextMenu.Item>
  {/if}

  {#if canDelete}
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash class="mr-2 size-4" />
      {m.common_actions_delete()}
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
