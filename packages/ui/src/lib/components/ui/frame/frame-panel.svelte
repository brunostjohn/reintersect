<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { cn, type WithElementRef } from "#lib/utils.js";

  let {
    class: className,
    children,
    ...restProps
  }: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<div
  data-slot="frame-panel"
  class={cn(
		"bg-background relative rounded-xl border bg-clip-padding p-5 shadow-sm before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius)+3px)] before:shadow-[0_1px_rgb(0_0_0/0.04)] dark:before:shadow-[0_-1px_rgb(255_255_255/0.06)]",
		className
	)}
  {...restProps}
>
  {@render children?.()}
</div>
