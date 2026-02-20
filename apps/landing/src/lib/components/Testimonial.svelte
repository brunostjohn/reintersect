<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    text: Snippet;
    image: Snippet;
    name: string;
    titleAndCompany: string;
  }

  const { text, image, name, titleAndCompany }: Props = $props();
</script>

<div class="flex flex-col gap-4">
  <blockquote
    class="border-l-4 pl-4 text-base sm:text-lg md:text-xl font-medium text-muted-foreground"
  >
    {@render text?.()}
  </blockquote>
  <div class="flex items-center gap-2">
    {@render image?.()}
    <div>
      <p class="text-sm font-medium">{name}</p>
      <p class="text-xs sm:text-sm text-muted-foreground">{titleAndCompany}</p>
    </div>
  </div>
</div>
