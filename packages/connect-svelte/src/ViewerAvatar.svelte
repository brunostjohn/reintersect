<script lang="ts">
  import type { ViewAuthor } from "./types";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import ExternalPersonAvatar from "./ExternalPersonAvatar.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";

  interface Props {
    author: ViewAuthor;
    sizes: string;
    class?: string;
  }

  const { author, sizes, class: className }: Props = $props();

  const viewer = useViewerContent();

  const imageUrl = $derived(viewer?.resolveUrl(author.avatarUrl) ?? author.avatarUrl);
</script>

{#if author.kind === "external"}
  <ExternalPersonAvatar id={author.id} name={author.name} {imageUrl} {sizes} class={className} />
{:else}
  <FacehashAvatar
    id={author.id}
    name={userDisplayName({ name: author.name }, "")}
    {imageUrl}
    {sizes}
    class={className}
  />
{/if}
