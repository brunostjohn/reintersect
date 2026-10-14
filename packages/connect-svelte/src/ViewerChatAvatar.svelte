<script lang="ts">
  import type { ViewAuthor } from "./types";
  import ReintersectMarkAvatar from "@reintersect/ui/components/ReintersectMarkAvatar";
  import ViewerAvatar from "./ViewerAvatar.svelte";

  interface Props {
    author: ViewAuthor;
    sizes: string;
    class?: string;
  }

  const { author, sizes, class: className }: Props = $props();
</script>

{#if author.kind === "agent"}
  <ReintersectMarkAvatar class={className} />
{:else}
  <ViewerAvatar {author} {sizes} class={className} />
{/if}
