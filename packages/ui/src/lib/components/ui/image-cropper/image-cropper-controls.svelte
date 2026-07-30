<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "#lib/utils.js";

  const { class: className, children, ...rest }: HTMLAttributes<HTMLDivElement> = $props();
</script>

<div {...rest} class={cn("flex w-full place-items-center justify-center gap-2", className)}>
  {@render children?.()}
</div>
