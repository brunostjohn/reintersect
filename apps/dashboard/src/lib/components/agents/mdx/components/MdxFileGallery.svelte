<script lang="ts">
  import type { Snippet } from "svelte";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<ImageGallery>
  <div class="not-prose my-3 flex max-w-full flex-wrap items-start gap-2 [&>*]:my-0">
    {@render children()}
  </div>
</ImageGallery>
