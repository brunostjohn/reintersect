<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { DropdownContextMenu, Tooltip } from "@reintersect/ui";
  import ChatMessageActions from "./ChatMessageActions.svelte";

  interface Props {
    open: boolean;
    onReply: () => void;
    onMore?: () => void;
    onOpenConversation?: () => void;
    openConversationIntent?: Attachment<HTMLElement>;
  }

  const { open, onReply, onMore, onOpenConversation, openConversationIntent }: Props = $props();

  let emojiPickerOpen = $state(false);
</script>

<Tooltip.Provider>
  <DropdownContextMenu.Root>
    <ChatMessageActions
      open={open || emojiPickerOpen}
      bind:emojiPickerOpen
      onReact={() => undefined}
      {onReply}
      onCopyLink={() => undefined}
      {onOpenConversation}
      {openConversationIntent}
      {onMore}
    />
  </DropdownContextMenu.Root>
</Tooltip.Provider>
