<script lang="ts">
  import type { Component } from "svelte";
  import Minus from "@lucide/svelte/icons/minus";
  import Plus from "@lucide/svelte/icons/plus";
  import Scan from "@lucide/svelte/icons/scan";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Tooltip } from "@reintersect/ui";

  interface Props {
    canZoomIn: boolean;
    canZoomOut: boolean;
    canFit: boolean;
    onZoomIn: () => void;
    onZoomOut: () => void;
    onFit: () => void;
    class?: string;
  }

  const {
    canZoomIn,
    canZoomOut,
    canFit,
    onZoomIn,
    onZoomOut,
    onFit,
    class: className,
  }: Props = $props();

  const PILL =
    "size-9 rounded-full border border-card-foreground/15 bg-primary-foreground/90 text-primary shadow-md backdrop-blur-lg backdrop-saturate-150 hover:bg-muted hover:text-primary dark:bg-muted dark:backdrop-brightness-75 dark:hover:bg-card-foreground/20";
</script>

{#snippet control(label: string, shown: boolean, onclick: () => void, Icon: Component)}
  <Tooltip.Root delayDuration={800}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          aria-label={label}
          class={cn(PILL, !shown && "invisible")}
          {onclick}
        >
          <Icon />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{label}</Tooltip.Content>
  </Tooltip.Root>
{/snippet}

<div
  class={cn(
    "absolute bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] flex items-center gap-2",
    className,
  )}
>
  {@render control(m.passport_map_fit(), canFit, onFit, Scan)}
  {@render control(m.passport_map_zoom_out(), canZoomOut, onZoomOut, Minus)}
  {@render control(m.passport_map_zoom_in(), canZoomIn, onZoomIn, Plus)}
</div>
