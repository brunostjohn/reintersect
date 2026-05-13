<script lang="ts">
  import type { Component } from "svelte";
  import { Toggle, Tooltip } from "@reintersect/ui";

  interface Props {
    label: string;
    icon: Component;
    shortcut: string;
    pressed: boolean;
    onPressedChange: (pressed: boolean) => void;
  }

  const { label, icon: Icon, shortcut, pressed, onPressedChange }: Props = $props();
</script>

<Tooltip.Root delayDuration={500}>
  <Tooltip.Trigger>
    {#snippet child({ props: triggerProps })}
      <Toggle
        {...triggerProps}
        {pressed}
        {onPressedChange}
        aria-label="toggle bold"
        class="h-7 w-7 min-w-6 p-0 hover:bg-muted/50 hover:text-primary"
      >
        <Icon class="size-4" />
      </Toggle>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex flex-row items-center gap-2">
    <p>{label}</p>
    <span class="rounded-sm bg-muted px-1 py-0.5 text-xs text-muted-foreground">⌘{shortcut}</span>
  </Tooltip.Content>
</Tooltip.Root>
