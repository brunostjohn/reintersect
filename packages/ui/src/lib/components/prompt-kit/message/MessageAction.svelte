<script lang="ts">
  import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
  } from "#lib/components/ui/tooltip/index.js";
  import type { Snippet } from "svelte";
  import type { Tooltip as TooltipPrimitive } from "bits-ui";

  let {
    tooltip,
    side = "top",
    class: className,
    tooltipEnabled = true,
    children,
    ...restProps
  }: {
    tooltip: Snippet;
    side?: "top" | "bottom" | "left" | "right";
    class?: string;
    tooltipEnabled?: boolean;
    children: Snippet;
  } & TooltipPrimitive.RootProps = $props();
</script>

<TooltipProvider>
  <Tooltip delayDuration={60} {...restProps}>
    <TooltipTrigger> {@render children()} </TooltipTrigger>

    {#if tooltipEnabled}
      <TooltipContent {side} class={className}> {@render tooltip()} </TooltipContent>
    {/if}
  </Tooltip>
</TooltipProvider>
