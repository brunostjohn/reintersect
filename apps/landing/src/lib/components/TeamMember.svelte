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

<div class="flex flex-col gap-4 sm:flex-row sm:items-center">
  {@render image?.()}
  <div>
    <p class="text-base font-semibold md:text-lg">{name}</p>
    <p class="mb-2 text-xs text-muted-foreground md:text-sm">{title}</p>
    <p class="text-sm font-medium text-primary/90 md:text-base">
      {@render text?.()}
    </p>
  </div>
</div>
