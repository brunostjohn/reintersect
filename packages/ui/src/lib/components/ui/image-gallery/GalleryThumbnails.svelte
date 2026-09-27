<script lang="ts" module>
  interface ThumbnailStrip {
    observer: IntersectionObserver;
    requests: Map<Element, () => void>;
  }

  const strips = new WeakMap<Element, ThumbnailStrip>();

  const stripFor = (root: Element) => {
    const known = strips.get(root);
    if (known) return known;

    const requests = new Map<Element, () => void>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries
          .filter((entry) => entry.isIntersecting)
          .forEach(({ target }) => {
            const request = requests.get(target);
            requests.delete(target);
            observer.unobserve(target);
            request?.();
          });
      },
      { root, rootMargin: "0px 240px" },
    );
    const strip = { observer, requests };
    strips.set(root, strip);
    return strip;
  };

  const observeThumbnail = (request: (() => void) | undefined) => (element: HTMLElement) => {
    const root = element.closest("nav");
    if (!(request && root)) return;

    const { observer, requests } = stripFor(root);
    requests.set(element, request);
    observer.observe(element);
    return () => {
      requests.delete(element);
      observer.unobserve(element);
    };
  };
</script>

<script lang="ts">
  import type { GalleryItem } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { galleryPlaceholder } from "./placeholder.ts";

  interface Props {
    images: readonly GalleryItem[];
    activeKey: GalleryItem["key"];
    onselect: (index: number) => void;
  }

  const { images, activeKey, onselect }: Props = $props();

  const documentStrip = $derived(images[0]?.document !== undefined);
  const thumbnailLabel = (image: GalleryItem, index: number) => {
    if (image.document) return m.ui_gallery_view_page({ number: index + 1 });
    return image.alt
      ? m.ui_gallery_view_image_with_alt({ number: index + 1, alt: image.alt })
      : m.ui_gallery_view_image({ number: index + 1 });
  };
</script>

{#if images.length > 1}
  <nav
    class="image-gallery-thumbnails"
    aria-label={documentStrip ? m.ui_gallery_page_thumbnails() : m.ui_gallery_thumbnails()}
  >
    {#each images as image, index (image.key)}
      {@const placeholder = image.document ? undefined : galleryPlaceholder(image)}
      {@const src = image.thumbnailSrc ?? image.placeholderSrc ?? image.src}
      <button
        type="button"
        aria-label={thumbnailLabel(image, index)}
        aria-current={image.key === activeKey ? "true" : undefined}
        onclick={() => onselect(index)}
        {@attach (element) => {
          if (image.key === activeKey) {
            element.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" });
          }
        }}
        {@attach observeThumbnail(image.requestThumbnail)}
      >
        {#if placeholder?.startsWith("data:")}
          <img class="image-gallery-thumbnail-placeholder" src={placeholder} alt="">
        {/if}
        {#if src}
          <img {src} alt="" loading="eager" draggable="false">
        {:else}
          <span class="image-gallery-thumbnail-page" aria-hidden="true">{index + 1}</span>
        {/if}
      </button>
    {/each}
  </nav>
{/if}
