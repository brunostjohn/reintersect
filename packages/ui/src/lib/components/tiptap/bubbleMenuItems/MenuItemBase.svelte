<script lang="ts">
  import { Toggle, Tooltip } from "$lib/components/ui";
  import type { Component } from "svelte";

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
    {#snippet child({ props })}
      <Toggle
        {...props}
        {pressed}
        {onPressedChange}
        aria-label="toggle bold"
        class="hover:bg-muted/50 hover:text-primary h-7 w-7 min-w-6 p-0"
      >
        <Icon class="size-4" />
      </Toggle>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex flex-row items-center gap-2">
    <p>{label}</p>
    <span class="bg-muted text-muted-foreground rounded-sm px-1 py-0.5 text-xs"> ⌘{shortcut} </span>
  </Tooltip.Content>
</Tooltip.Root>
