<script module lang="ts">
  export const REPLY_LINE_JUMP_CLASS =
    "flex min-w-0 items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    children: Snippet;
  }

  const { children, class: className, ...rest }: Props = $props();
</script>

<div
  {...rest}
  class={cn(
    "relative mb-1 flex h-4 min-w-0 items-center pl-11 text-[12px] leading-4 text-muted-foreground",
    className,
  )}
>
  <span
    aria-hidden="true"
    class="absolute left-4 top-2 h-3 w-6 rounded-tl-md border-l-[1.5px] border-t-[1.5px] border-muted-foreground/40"
  ></span>

  {@render children()}
</div>
