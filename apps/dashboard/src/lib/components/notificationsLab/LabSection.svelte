<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    title: string;
    count?: number;
    trailing?: Snippet;
    children: Snippet;
    class?: string;
  }

  const { title, count, trailing, children, class: className }: Props = $props();
</script>

<section class={cn("flex flex-col gap-2", className)} aria-label={title}>
  <header class="flex h-7 items-center gap-2 px-1">
    <h2 class="text-[13px] font-medium text-foreground">{title}</h2>
    {#if count !== undefined && count > 0}
      <span class="text-[13px] tabular-nums text-muted-foreground">{count}</span>
    {/if}
    {#if trailing}
      <div class="ms-auto flex items-center">{@render trailing()}</div>
    {/if}
  </header>
  {@render children()}
</section>
