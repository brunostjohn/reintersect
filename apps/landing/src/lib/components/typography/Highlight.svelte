<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    children: Snippet;
  }

  const { children, class: className, ...rest }: Props = $props();
</script>

<span {...rest} class={cn("tracking-tight text-primary", className)}>
  {@render children?.()}
</span>
