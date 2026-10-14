<script lang="ts">
  import type {
    ImageGallery as GalleryStore,
    ImageGallerySource,
  } from "@reintersect/ui/image-gallery";
  import type { Snippet } from "svelte";
  import type { AgentGalleryImage } from "./types";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { GalleryViewer } from "@reintersect/ui/image-gallery";
  import { onDestroy } from "svelte";
  import { provideImageGallery, useImageGallery } from "./context";
  import GalleryDocumentActions from "./GalleryDocumentActions.svelte";

  interface Props {
    children: Snippet<[GalleryStore<AgentGalleryImage>]>;
    source?: ImageGallerySource;
  }

  const { children, source }: Props = $props();

  const parentGallery = useImageGallery();
  // svelte-ignore state_referenced_locally
  const gallery = parentGallery ?? provideImageGallery(source);

  onDestroy(() => {
    if (!parentGallery) gallery.close();
  });
</script>

{@render children(gallery)}

{#if !parentGallery && gallery.request}
  <GalleryViewer
    images={gallery.images}
    request={gallery.request}
    showCaption
    onclose={() => gallery.close()}
  >
    {#snippet actions(key)}
      {@const image = gallery.images.find((item) => item.key === key)}
      {#if image?.document}
        <GalleryDocumentActions document={image.document} />
      {:else if image?.external && image.src.startsWith("https://")}
        <Button
          variant="ghost"
          size="icon"
          class="size-11"
          href={image.src}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={m.common_actions_open_original()}
          title={m.common_actions_open_original()}
        >
          <ExternalLink aria-hidden="true" />
        </Button>
      {/if}
    {/snippet}
  </GalleryViewer>
{/if}
