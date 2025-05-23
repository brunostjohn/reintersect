<script lang="ts">
  import { cn } from "@reintersect/ui";
  import type { HTMLAttributes } from "svelte/elements";

  const { children, class: className, ...props }: HTMLAttributes<HTMLDivElement> = $props();
</script>

<div
  class={cn(
    "absolute right-3 top-3 flex flex-row rounded px-0.5 opacity-0 group-hover/node-image:opacity-100",
    "bg-background border-[0.5px] border-opacity-10 bg-opacity-75 backdrop-blur-xl backdrop-saturate-150",
    className
  )}
  {...props}
>
  {@render children?.()}
</div>
