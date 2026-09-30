<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn, Tooltip } from "@reintersect/ui";

  interface Props {
    children: Snippet;
    class?: string;
  }

  const { children, class: className }: Props = $props();
</script>

<Tooltip.Provider>
  <div class={cn("bg-background text-foreground", className)}>{@render children()}</div>
</Tooltip.Provider>
