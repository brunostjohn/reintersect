<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    lead?: Snippet;
    class?: string;
    children: Snippet;
  }

  const { lead, class: className, children }: Props = $props();
</script>

<li class={cn("flex min-h-6 min-w-0 items-center gap-2", className)}>
  <span class="flex w-4 shrink-0 items-center justify-center">{@render lead?.()}</span>
  <span class="min-w-0 truncate">{@render children()}</span>
</li>
