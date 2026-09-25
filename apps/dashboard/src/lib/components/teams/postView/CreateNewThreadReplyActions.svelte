<script lang="ts">
  import type { EmojiPick } from "$lib/customEmoji";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { Button, cn, Popover } from "@reintersect/ui";
  import ReplySendButton from "$lib/components/teams/postView/ReplySendButton.svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";

  interface Props {
    onSend: () => void;
    onAttachFile: () => void;
    onInsertEmoji: (pick: EmojiPick) => void;
    teamId?: string | null;
    onEmojiPickerOpenChange: (open: boolean) => void;
    readyToSend: boolean;
    sendsOnEnter: boolean;
    class?: string;
  }

  const {
    onSend,
    onAttachFile,
    onInsertEmoji,
    teamId = null,
    onEmojiPickerOpenChange,
    readyToSend,
    sendsOnEnter = false,
    class: className,
  }: Props = $props();

  let emojiPickerOpen = $state(false);

  const handleEmojiSelect = (pick: EmojiPick) => {
    onInsertEmoji(pick);
    emojiPickerOpen = false;
  };
</script>

<div class={cn("mt-auto flex w-full items-center justify-between gap-2", className)}>
  <div class="flex items-center gap-1">
    <Button
      variant="ghost"
      class="ml-1 size-8 rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:ml-0 md:size-6"
      size="icon"
      aria-label="Attach file"
      onclick={onAttachFile}
    >
      <Paperclip />
    </Button>
    <Popover.Root bind:open={emojiPickerOpen} onOpenChange={onEmojiPickerOpenChange}>
      <Popover.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            class="size-8 rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:size-6"
            size="icon"
            aria-label="Insert emoji"
          >
            <SmilePlus />
          </Button>
        {/snippet}
      </Popover.Trigger>
      <Popover.Content
        class="w-fit p-0"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
        }}
      >
        <WorkspaceEmojiPicker surface="composer" {teamId} onPick={handleEmojiSelect} />
      </Popover.Content>
    </Popover.Root>
  </div>
  <ReplySendButton {onSend} {readyToSend} {sendsOnEnter} />
</div>
