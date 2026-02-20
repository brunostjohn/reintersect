<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";

  interface Props extends HTMLAttributes<HTMLHeadingElement> {
    children: Snippet;
    asElement?: "h1" | "h2" | "h3";
  }

  const variants = {
    base: "font-serif",
    h1: "text-4xl sm:text-5xl md:text-6xl",
    h2: "text-3xl sm:text-4xl md:text-5xl",
    h3: "text-2xl sm:text-3xl md:text-4xl",
  };

  const { children, asElement = "h1", class: className, ...rest }: Props = $props();
</script>

<svelte:element
  this={asElement}
  {...rest}
  class={cn(variants.base, variants[asElement], className)}
>
  {@render children?.()}
</svelte:element>
