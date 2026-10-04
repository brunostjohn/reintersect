<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    id: string;
    title: string;
    description?: string;
    children: Snippet;
  }

  const { id, title, description, children }: Props = $props();
</script>

<section class="flex flex-col gap-3" aria-labelledby={id}>
  <div class="flex flex-col gap-0.5">
    <h2 {id} class="text-sm font-medium">{title}</h2>
    {#if description}
      <p class="text-pretty text-[13px] text-muted-foreground">{description}</p>
    {/if}
  </div>

  <div class="overflow-hidden rounded-xl border border-border/70">{@render children()}</div>
</section>
