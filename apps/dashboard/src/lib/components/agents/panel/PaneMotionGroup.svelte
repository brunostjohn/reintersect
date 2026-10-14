<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PaneMotion } from "./paneMotion.svelte";
  import { cn, Resizable } from "@reintersect/ui";
  import { provideListSettling } from "$lib/components/zero";

  interface Props {
    motion: PaneMotion;
    onLayoutChange: (layout: number[]) => void;
    class?: string;
    children: Snippet;
  }

  const { motion, onLayoutChange, class: className, children }: Props = $props();

  provideListSettling(() => motion.direction !== undefined);
</script>

<Resizable.PaneGroup
  direction="horizontal"
  {onLayoutChange}
  class={cn("pane-motion-group", className)}
  data-pane-animating={motion.direction}
  ontransitionend={motion.ontransitionend}
>
  {@render children()}
</Resizable.PaneGroup>

<style>
  :global(.pane-motion-group[data-pane-animating] > [data-pane]) {
    transition-property: flex-grow;
  }

  :global(.pane-motion-group[data-pane-animating="open"] > [data-pane]) {
    transition-duration: 220ms;
    transition-timing-function: cubic-bezier(0.33, 1, 0.68, 1);
  }

  :global(.pane-motion-group[data-pane-animating="close"] > [data-pane]) {
    transition-duration: 180ms;
    transition-timing-function: cubic-bezier(0.65, 0, 0.35, 1);
  }

  :global(.pane-motion-group[data-pane-animating] > [data-pane] > [data-pane-motion-host]) {
    will-change: transform;
    contain: layout paint style;
  }
</style>
