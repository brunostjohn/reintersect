<script lang="ts">
  import type { EmojiPick } from "$lib/customEmoji";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { Button, cn, Popover, Tooltip } from "@reintersect/ui";
  import ReplySendButton from "$lib/components/teams/postView/ReplySendButton.svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onSend: () => void;
    onAttachFile: () => void;
    onInsertEmoji: (pick: EmojiPick) => void;
    teamId?: string | null;
    readyToSend: boolean;
    sendsOnEnter: boolean;
    resolveOnSend?: boolean;
    canResolve?: boolean;
    class?: string;
  }

  let {
    onSend,
    onAttachFile,
    onInsertEmoji,
    teamId = null,
    readyToSend,
    sendsOnEnter = false,
    resolveOnSend = $bindable(false),
    canResolve = false,
    class: className,
  }: Props = $props();

  let emojiPickerOpen = $state(false);

  const resolveTooltip = $derived(
    resolveOnSend
      ? "Sending this reply will resolve the conversation"
      : "Resolve the conversation with this reply",
  );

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
        <WorkspaceEmojiPicker surface="composer" {teamId} onPick={handleEmojiSelect} />
      </Popover.Content>
    </Popover.Root>
    {#if canResolve}
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              {...testIdProps("replyAndResolveToggle")}
              variant="ghost"
              size="icon"
              aria-pressed={resolveOnSend}
              aria-label="Resolve the conversation with this reply"
              class={cn(
                "h-8 gap-0 rounded-full transition-[background-color,color,padding] duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:h-6",
                resolveOnSend
                  ? "w-auto bg-muted px-2.5 text-brand-400 hover:bg-muted/70 md:px-2"
                  : "w-8 px-0 text-muted-foreground hover:bg-muted/60 hover:text-foreground md:w-6",
              )}
              onclick={() => (resolveOnSend = !resolveOnSend)}
            >
              <Gavel class="shrink-0" />
              <span
                class={cn(
                  "overflow-hidden whitespace-nowrap text-xs font-medium text-foreground transition-all duration-200 ease-in-out motion-reduce:transition-none",
                  resolveOnSend ? "ml-1.5 max-w-40 opacity-100" : "ml-0 max-w-0 opacity-0",
                )}
              >
                Reply &amp; resolve
              </span>
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
          <p>{resolveTooltip}</p>
        </Tooltip.Content>
      </Tooltip.Root>
    {/if}
  </div>
  <ReplySendButton {onSend} {readyToSend} {sendsOnEnter} {resolveOnSend} />
</div>
