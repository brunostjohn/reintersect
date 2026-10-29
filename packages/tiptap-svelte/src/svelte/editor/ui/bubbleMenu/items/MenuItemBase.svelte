<script lang="ts">
  import type { Component } from "svelte";
  import { cn, Toggle, Tooltip, toggleVariants } from "@reintersect/ui";
  import { BUBBLE_MENU_TOOLTIP_CLASS } from "#svelte/editor/ui/bubbleMenu/layer.ts";

  interface Props {
    label: string;
    icon: Component;
    shortcut?: string;
    pressed?: boolean;
    onPressedChange?: (pressed: boolean) => void;
    onclick?: () => void;
  }

  const { label, icon: Icon, shortcut, pressed, onPressedChange, onclick }: Props = $props();
</script>

<Tooltip.Root delayDuration={500}>
  <Tooltip.Trigger>
    {#snippet child({ props: triggerProps })}
      {#if onPressedChange}
        <Toggle
          {...triggerProps}
          {pressed}
          {onPressedChange}
          aria-label={label}
          class="h-7 w-7 min-w-6 p-0 hover:bg-muted/50 hover:text-primary"
        >
          <Icon class="size-4" />
        </Toggle>
      {:else}
        <button
          {...triggerProps}
          type="button"
          aria-label={label}
          {onclick}
          class={cn(
            toggleVariants({ variant: "default" }),
            "h-7 w-7 min-w-6 p-0 hover:bg-muted/50 hover:text-primary",
          )}
        >
          <Icon class="size-4" />
        </button>
      {/if}
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class={cn("flex flex-row items-center gap-2", BUBBLE_MENU_TOOLTIP_CLASS)}>
    <p>{label}</p>
    {#if shortcut}
      <span class="rounded-sm bg-muted px-1 py-0.5 text-xs text-muted-foreground">⌘{shortcut}</span>
    {/if}
  </Tooltip.Content>
</Tooltip.Root>
