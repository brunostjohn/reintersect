<script lang="ts">
  import type { Snippet } from "svelte";
  import { Button, cn, Tooltip } from "@reintersect/ui";
  import Shortcut from "$lib/components/Shortcut.svelte";
  import { OFF_HOVER, PILL_OFF_SURFACE, PILL_SURFACE } from "./controlStyles";

  type ControlLook = "tray" | "pill" | "segment";

  interface ShortcutKeys {
    meta?: boolean;
    shift?: boolean;
    keys?: string;
  }

  interface Props {
    label: string;
    tooltip: string;
    look?: ControlLook;
    pressed?: boolean;
    active?: boolean;
    off?: boolean;
    disabled?: boolean;
    shortcut?: ShortcutKeys;
    onclick: () => void;
    children: Snippet;
  }

  const {
    label,
    tooltip,
    look = "tray",
    pressed,
    active = false,
    off = false,
    disabled = false,
    shortcut,
    onclick,
    children,
  }: Props = $props();

  const LOOKS: Record<ControlLook, string> = {
    tray: "size-10 rounded-full text-primary hover:bg-muted/70 hover:text-primary",
    pill: cn(
      PILL_SURFACE,
      "size-12 rounded-full hover:bg-muted hover:text-primary dark:hover:bg-card-foreground/20",
    ),
    segment:
      "h-full w-12 rounded-l-full rounded-r-none pl-1 text-primary hover:bg-card-foreground/10 hover:text-primary",
  };

  const OFF_LOOKS: Record<ControlLook, string> = {
    tray: "bg-muted/50 text-muted-foreground",
    pill: cn(PILL_OFF_SURFACE, "hover:bg-destructive/25 dark:hover:bg-destructive/40"),
    segment: cn("text-destructive dark:text-red-400", OFF_HOVER),
  };

  const ACTIVE_LOOKS: Record<ControlLook, string> = {
    tray: "bg-muted/70",
    pill: "border-transparent bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground dark:bg-primary dark:hover:bg-primary/90",
    segment: "bg-card-foreground/10",
  };
</script>

<Tooltip.Root delayDuration={800}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        aria-label={label}
        aria-pressed={pressed}
        aria-disabled={disabled || undefined}
        data-off={off || undefined}
        class={cn(
          LOOKS[look],
          off && OFF_LOOKS[look],
          active && ACTIVE_LOOKS[look],
          disabled && "cursor-default opacity-50",
        )}
        onclick={disabled ? undefined : onclick}
      >
        {@render children()}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex items-center gap-2">
    <span>{tooltip}</span>

    {#if shortcut}
      <Shortcut meta={shortcut.meta} shift={shortcut.shift} keys={shortcut.keys} />
    {/if}
  </Tooltip.Content>
</Tooltip.Root>
