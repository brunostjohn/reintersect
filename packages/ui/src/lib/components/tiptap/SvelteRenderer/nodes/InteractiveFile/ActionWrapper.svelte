<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "$lib/utils";

  const { children, class: className, ...props }: HTMLAttributes<HTMLDivElement> = $props();
</script>

<div
  class={cn(
      "absolute right-3 top-3 flex flex-row rounded px-0.5 opacity-0 group-hover/node-file:opacity-100",
      "border-[0.5px] border-opacity-10 bg-background bg-opacity-75 backdrop-blur-xl backdrop-saturate-150",
      className
    )}
  {...props}
>
  {@render children?.()}
</div>
