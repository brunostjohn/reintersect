<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    children: Snippet;
    wrap?: boolean;
    announce?: boolean;
    class?: string;
  }

  const { children, wrap = false, announce = true, class: className }: Props = $props();
</script>

<span
  class={cn(
    "min-w-0 max-w-full text-muted-foreground",
    wrap ? "block text-pretty" : "block truncate",
    className,
  )}
  data-machine-text=""
>
  {#if announce}
    <span class="sr-only">{m.circle_chat_machine_written()}:</span>
  {/if}
  {@render children()}
</span>
