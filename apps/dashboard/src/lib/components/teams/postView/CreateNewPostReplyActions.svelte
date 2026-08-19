<script lang="ts">
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { Button, cn, Popover, Tooltip } from "@reintersect/ui";
  import { EmojiPicker } from "@reintersect/ui/emojiPicker";
  import ReplySendButton from "$lib/components/teams/postView/ReplySendButton.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onSend?: () => void;
    onAttachFile?: () => void;
    onInsertEmoji?: (emoji: string) => void;
    readyToSend: boolean;
    sendsOnEnter?: boolean;
    class?: string;
  }

  let {
    onSend,
    onAttachFile,
    onInsertEmoji,
    readyToSend,
    sendsOnEnter = false,
    class: className,
  }: Props = $props();

  let emojiPickerOpen = $state(false);

  const resolveTooltip = $derived(
    resolveOnSend
      ? "Sending this reply will resolve the conversation"
      : "Resolve the conversation with this reply",
  );

  const handleEmojiSelect = ({ skins: [{ native }] }: Emoji) => {
    onInsertEmoji?.(native);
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
    <Popover.Root bind:open={emojiPickerOpen}>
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
        <EmojiPicker onSelect={handleEmojiSelect} />
      </Popover.Content>
    </Popover.Root>
  </div>
  <ReplySendButton onSend={() => onSend?.()} {readyToSend} {sendsOnEnter} {resolveOnSend} />
</div>
