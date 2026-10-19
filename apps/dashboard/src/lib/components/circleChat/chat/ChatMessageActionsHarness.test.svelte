<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ChatPrimaryAction } from "$lib/components/circleChat/types";
  import { DropdownContextMenu, Tooltip } from "@reintersect/ui";
  import ChatMessageActions from "./ChatMessageActions.svelte";

  interface Props {
    open: boolean;
    pinned?: boolean;
    primaryAction: ChatPrimaryAction;
    onCopyLink?: () => Promise<void> | void;
    onMore?: () => void;
    onOpenConversation?: () => void;
    openConversationIntent?: Attachment<HTMLElement>;
  }

  const {
    open,
    pinned,
    primaryAction,
    onMore,
    onCopyLink = () => undefined,
    onOpenConversation,
    openConversationIntent,
  }: Props = $props();

  let emojiPickerOpen = $state(false);
</script>

<Tooltip.Provider>
  <DropdownContextMenu.Root>
    <ChatMessageActions
      open={open || emojiPickerOpen}
      {pinned}
      bind:emojiPickerOpen
      onReact={() => undefined}
      {primaryAction}
      {onCopyLink}
      {onOpenConversation}
      {openConversationIntent}
      {onMore}
    />
  </DropdownContextMenu.Root>
</Tooltip.Provider>
