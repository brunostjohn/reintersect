<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    title: string;
    description?: string;
    aside?: Snippet;
    children: Snippet;
  }

  const { title, description, aside, children }: Props = $props();
</script>

<section class="overflow-hidden rounded-xl border border-muted-foreground/20">
  <header
    class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-muted-foreground/20 px-4 py-3"
  >
    <div class="min-w-0 flex-1 basis-48">
      <h2 class="text-sm font-medium">{title}</h2>
      {#if description}
        <p class="mt-px text-[13px] text-muted-foreground">{description}</p>
      {/if}
    </div>
    {#if aside}
      <div class="ml-auto flex shrink-0 items-center gap-2">{@render aside()}</div>
    {/if}
  </header>

  <div class="-mt-px">
    {@render children()}
  </div>
</section>
