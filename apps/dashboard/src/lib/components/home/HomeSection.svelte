<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    title: string;
    trailing?: Snippet;
    children: Snippet;
    class?: string;
  }

  const { title, trailing, children, class: className }: Props = $props();
</script>

<section class={cn("flex flex-col gap-2", className)} aria-label={title}>
  <header class="flex h-7 items-center gap-2 px-2.5">
    <h2 class="text-[13px] font-medium text-foreground">{title}</h2>
    {#if trailing}
      <div class="ms-auto flex items-center">{@render trailing()}</div>
    {/if}
  </header>
  {@render children()}
</section>
