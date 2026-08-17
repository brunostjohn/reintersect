<script lang="ts">
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import { EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { Shortcut } from "$lib/components";
  import { invariant, testIdProps } from "$lib/utils";

  interface Props {
    onSend?: () => void;
    onAttachFile?: () => void;
    onInsertEmoji?: (emoji: string) => void;
    onEmojiPickerOpenChange?: (open: boolean) => void;
    readyToSend: boolean;
    sendsOnEnter?: boolean;
    class?: string;
  }

  const {
    onSend,
    onAttachFile,
    onInsertEmoji,
    onEmojiPickerOpenChange,
    readyToSend,
    sendsOnEnter = false,
    class: className,
  }: Props = $props();

  let emojiPickerOpen = $state(false);

  const handleSend = () => {
    invariant(onSend, "onSend not found");
    onSend();
  };

  const handleAttachFile = () => {
    invariant(onAttachFile, "onAttachFile not found");
    onAttachFile();
  };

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
      onclick={handleAttachFile}
    >
      <Paperclip />
    </Button>
    <Popover.Root
      bind:open={emojiPickerOpen}
      onOpenChange={(open) => onEmojiPickerOpenChange?.(open)}
    >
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
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <Button
          {...mergeProps(tooltipProps, {
            onclick: handleSend,
          })}
          {...testIdProps("sendReplyButton")}
          class="aspect-square size-8 rounded-full border border-brand-500 bg-brand-600 text-white hover:border-brand-600 hover:bg-brand-700 md:size-6"
          size="icon"
          disabled={!readyToSend}
        >
          <ArrowUp />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content class="flex gap-2">
      <p>Send</p>
      <Shortcut meta={!sendsOnEnter} enter />
    </Tooltip.Content>
  </Tooltip.Root>
</div>
