<script lang="ts" module>
  import { cn, type WithElementRef } from "#lib/utils.js";
  import type { HTMLAttributes } from "svelte/elements";
  import type { Snippet } from "svelte";

  export interface QueueItemIndicatorProps extends WithElementRef<HTMLAttributes<HTMLSpanElement>> {
    completed?: boolean;
    inProgress?: boolean;
    children?: Snippet;
  }
</script>

<script lang="ts">
  let {
    completed = false,
    inProgress = false,
    class: className,
    children,
    ref = $bindable(null),
    ...restProps
  }: QueueItemIndicatorProps = $props();

  const tone = $derived.by(() => {
    if (completed) return "border-muted-foreground/20 bg-muted-foreground/10";
    if (inProgress) return "border-primary bg-primary/40";
    return "border-muted-foreground/50";
  });
</script>

<span
  bind:this={ref}
  class={cn("mt-0.5 inline-block size-2.5 rounded-full border", tone, className)}
  {...restProps}
>
  {@render children?.()}
</span>
