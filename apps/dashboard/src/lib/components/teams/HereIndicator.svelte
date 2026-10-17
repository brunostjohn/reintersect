<script lang="ts">
  import type { TransitionConfig } from "svelte/transition";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";

  interface Props {
    count: number;
    class?: string;
  }

  const { count, class: className }: Props = $props();

  const transitionHereIndicator = (node: Element): TransitionConfig => {
    if (prefersReducedMotion.current) {
      return { duration: 0 };
    }

    const { width } = node.getBoundingClientRect();

    return {
      duration: 140,
      easing: cubicOut,
      css: (t) => {
        const y = (1 - t) * 4;

        return `width: ${t * width}px; opacity: ${t}; overflow: hidden; transform: translate3d(0, ${y}px, 0);`;
      },
    };
  };
</script>

<div
  class={cn(
    "flex shrink-0 select-none items-center gap-1.5 text-nowrap text-sm text-muted-foreground will-change-transform",
    className,
  )}
  transition:transitionHereIndicator
>
  <span class="size-1.5 rounded-full bg-green-500" aria-hidden="true"></span>
  {m.circles_here_count({ count })}
</div>
