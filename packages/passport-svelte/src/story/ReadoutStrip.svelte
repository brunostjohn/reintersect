<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui";

  interface Props {
    muted?: boolean;
    class?: string;
    children: Snippet;
  }

  const { muted = false, class: className, children }: Props = $props();
</script>

<p
  class={cn(
    "flex flex-wrap gap-x-3.5 gap-y-1.5 font-[family-name:var(--passport-mono)] text-xs font-medium uppercase leading-[1.4] tracking-[0.06em] tabular-nums",
    muted
      ? "min-h-[1.4em] text-[color:var(--passport-secondary)]"
      : "text-[color:var(--passport-yours-text)]",
    className,
  )}
>
  {@render children()}
</p>
