<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    image: Snippet;
    name: string;
    title: string;
    text: Snippet;
  }

  const { image, name, title, text }: Props = $props();
</script>

<div class="flex sm:flex-row flex-col sm:items-center gap-4">
  {@render image?.()}
  <div>
    <p class="text-base md:text-lg font-semibold">{name}</p>
    <p class="mb-2 text-xs md:text-sm text-muted-foreground">{title}</p>
    <p class="font-medium text-primary/90 text-sm md:text-base">
      {@render text?.()}
    </p>
  </div>
</div>
