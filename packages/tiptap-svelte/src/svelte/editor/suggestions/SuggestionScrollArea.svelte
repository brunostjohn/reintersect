<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui";
  import { ScrollArea } from "bits-ui";

  interface Props {
    children: Snippet;
    class?: string;
  }

  const { children, class: className }: Props = $props();
</script>

<ScrollArea.Root
  type="auto"
  class={cn("relative flex min-h-0 flex-col overflow-hidden [&:has([data-scroll-area-scrollbar])_[data-suggestion-content]]:pr-2", className)}
>
  <ScrollArea.Viewport tabindex={-1} class="min-h-0 overscroll-contain rounded-[inherit]">
    <div data-suggestion-content>{@render children()}</div>
  </ScrollArea.Viewport>
  <ScrollArea.Scrollbar orientation="vertical" class="flex w-2 touch-none select-none p-0.5">
    <ScrollArea.Thumb class="relative flex-1 rounded-full bg-muted-foreground/50" />
  </ScrollArea.Scrollbar>
</ScrollArea.Root>
