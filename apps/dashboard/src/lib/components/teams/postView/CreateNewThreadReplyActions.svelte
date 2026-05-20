<script lang="ts">
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import { Button, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { Shortcut } from "$lib/components";
  import { isMac } from "$lib/hooks";
  import { invariant, testIdProps } from "$lib/utils";

  interface Props {
    onSend?: () => void;
    onAttachFile?: () => void;
    isFocused: boolean;
    readyToSend: boolean;
    class?: string;
  }

  const { onSend, onAttachFile, isFocused, readyToSend, class: className }: Props = $props();

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (isMac ? e.metaKey : e.ctrlKey) && isFocused && readyToSend) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSend = () => {
    invariant(onSend, "onSend not found");
    onSend();
  };
  const handleAttachFile = () => {
    invariant(onAttachFile, "onAttachFile not found");
    onAttachFile();
  };
</script>

<svelte:window on:keydown={handleKeyDown} />

<div class={cn("mt-auto flex w-full items-center justify-between gap-2", className)}>
  <Button
    variant="ghost"
    class="ml-1 size-8 rounded-full text-muted-foreground hover:text-primary md:ml-0 md:size-6"
    size="icon"
    onclick={handleAttachFile}
  >
    <Paperclip />
  </Button>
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
      <Shortcut meta enter />
    </Tooltip.Content>
  </Tooltip.Root>
</div>
