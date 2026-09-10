<script lang="ts">
  import type { GalleryRequest } from "@reintersect/ui/image-gallery";
  import type { LightboxImage } from "./types";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { Button } from "@reintersect/ui";
  import { GalleryViewer } from "@reintersect/ui/image-gallery";

  interface Props {
    images: readonly LightboxImage[];
    open?: boolean;
    index?: number;
    opener?: HTMLElement;
    keyboard?: boolean;
    container?: HTMLElement;
  }

  let {
    images,
    open = $bindable(false),
    index = $bindable(0),
    opener,
    keyboard = false,
    container,
  }: Props = $props();

  const items = $derived.by(() => {
    if (!(open && opener)) return [];

    const origin = opener;
    const thumbnails = Array.from(
      (container ?? opener).querySelectorAll<HTMLElement>("[data-gallery-image-id]"),
    );

    return images.map((image) => {
      const element =
        thumbnails.find((button) => button.dataset.galleryImageId === image.id) ?? origin;
      const thumbnail = element.querySelector("img");

      return {
        key: image.id,
        element,
        src: image.url,
        alt: image.alt,
        width: image.width ?? thumbnail?.naturalWidth ?? 0,
        height: image.height ?? thumbnail?.naturalHeight ?? 0,
        external: image.external === true && image.url.startsWith("https://"),
      };
    });
  });

  const request = $derived.by((): GalleryRequest | undefined => {
    if (!(open && opener)) return;
    const selected = items[Math.min(index, items.length - 1)];
    if (selected === undefined) return;
    return { key: selected.key, opener, keyboard, source: "agent_chat" };
  });
</script>

{#if open && request}
  <GalleryViewer
    images={items}
    {request}
    showCaption
    onchange={(activeIndex) => (index = activeIndex)}
    onclose={() => (open = false)}
  >
    {#snippet actions(key)}
      {@const image = items.find((item) => item.key === key)}
      {#if image?.external}
        <Button
          variant="ghost"
          size="icon"
          class="size-11"
          href={image.src}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open original"
          title="Open original"
        >
          <ExternalLink aria-hidden="true" />
        </Button>
      {/if}
    {/snippet}
  </GalleryViewer>
{/if}
