<script lang="ts">
  import { ArrowUp } from "@reintersect/ui/icons";
  import { Button, mergeProps, Tooltip } from "@reintersect/ui";
  import { Shortcut } from "$lib/components";
  import { isMac } from "$lib/hooks";
  import { cn } from "@reintersect/ui";

  interface Props {
    onSend?: () => void;
    isFocused: boolean;
    readyToSend: boolean;
    class?: string;
  }

  const { onSend, isFocused, readyToSend, class: className }: Props = $props();

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (isMac ? e.metaKey : e.ctrlKey) && isFocused) {
      e.preventDefault();
      onSend?.();
    }
  };

  const handleSend = () => {
    onSend?.();
  };
</script>

<svelte:window on:keydown={handleKeyDown} />

<div class={cn("mt-auto flex items-center gap-2", className)}>
  <!-- <Button
      variant="ghost"
      class="text-muted-foreground hover:text-primary h-6 w-6 rounded-full"
      size="icon"
    >
      <Paperclip />
    </Button> -->
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <Button
          {...mergeProps(tooltipProps, {
            onclick: handleSend,
          })}
          class="aspect-square h-6 w-6 rounded-full border border-brand-500 bg-brand-600 text-white hover:border-brand-600 hover:bg-brand-700"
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
