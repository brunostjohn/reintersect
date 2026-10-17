<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    children: Snippet;
    alert?: boolean;
    class?: string;
  }

  const { children, alert = false, class: className }: Props = $props();
</script>

<div
  class={cn(
    "flex min-h-11 items-center gap-3 rounded-xl border border-card-foreground/15 bg-primary-foreground/90 py-1.5 pl-3 pr-1.5 text-[13px] text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75",
    className,
  )}
  role={alert ? "alert" : "status"}
  aria-live="polite"
>
  {@render children()}
</div>
