<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    children: Snippet;
  }

  const { children, class: className, ...rest }: Props = $props();
</script>

<div {...rest} class={cn("flex flex-col items-start justify-start gap-8", className)}>
  {@render children?.()}
</div>
