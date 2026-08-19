<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Copy from "@lucide/svelte/icons/copy";
  import Link from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { getMessagePermalink } from "@reintersect/effect/schema";
  import { contentToClipboardPayload, writeClipboardPayload } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    content: JSONContent;
    messageId: string;
    personId: string;
    isOwnMessage: boolean;
    onEdit: () => void;
    onDelete: () => void;
  }

  const { content, messageId, personId, isOwnMessage, onEdit, onDelete }: Props = $props();

  const invocation = DropdownContextMenu.useContextMenuInvocation();
  const messagePayload = $derived(
    invocation.current ? contentToClipboardPayload(content, "messages") : null,
  );
  const messageText = $derived(messagePayload?.text ?? "");
  const hasMessageText = $derived(messageText.trim().length > 0);
  const handleCopyError = standardErrorHandlerFactory("Failed to copy the message text.");

  const handleCopyText = async () => {
    if (!(hasMessageText && messagePayload)) return;
    try {
      await writeClipboardPayload(messagePayload);
    } catch (error) {
      handleCopyError(error);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      getMessagePermalink({ origin: window.location.origin, personId, messageId }),
    );
  };
</script>

<DropdownContextMenu.Content onCloseAutoFocus={(event) => event.preventDefault()} class="min-w-52">
  <RichContentContextMenuItems hasFollowingItems={hasMessageText || isOwnMessage} />
  {#if hasMessageText}
    <DropdownContextMenu.Item onSelect={handleCopyText}>
      <Copy class="mr-2 size-4" />
      Copy text
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item onSelect={handleCopyLink}>
    <Link class="mr-2 size-4" />
    Copy message link
  </DropdownContextMenu.Item>
  {#if isOwnMessage}
    <DropdownContextMenu.Item onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      Edit message
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item destructive onSelect={onDelete}>
      <Trash2 class="mr-2 size-4" />
      Delete message
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
