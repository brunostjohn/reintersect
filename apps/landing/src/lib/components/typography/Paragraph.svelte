<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    children: Snippet;
  }

  const { children, class: className, ...rest }: Props = $props();
</script>

<p
  {...rest}
  class={cn(
    "text-justify text-base font-medium tracking-tight text-primary/70 sm:text-xl md:text-2xl",
    className
  )}
>
  {@render children?.()}
</p>
