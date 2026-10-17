<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import ImageOff from "@lucide/svelte/icons/image-off";
  import { intAttr, stringAttr } from "@reintersect/agent-markdown-svelte";
  import {
    resolveImageThumbUrl,
    resolveImageUrl,
  } from "@reintersect/agent-markdown-svelte/imageAttrs";
  import { m } from "@reintersect/copy/messages";
  import { attachmentVariantUrl, buildAttachmentPictureSources } from "@reintersect/tiptap-svelte";
  import { Button } from "@reintersect/ui";
  import { prefersReducedMotion } from "svelte/motion";
  import { SvelteSet } from "svelte/reactivity";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";

  const EDGE_THRESHOLD_PX = 2;
  const SCROLL_VIEWPORT_FRACTION = 0.9;
  const THUMBNAIL_WIDTH = 160;
  const THUMBNAIL_HEIGHT = 112;

  interface Props {
    props: Record<string, unknown>;
    token: { tokens?: readonly unknown[] };
  }

  const { token }: Props = $props();

  let strip = $state<HTMLDivElement>();
  let canScrollBack = $state(false);
  let canScrollForward = $state(false);

  const failedUrls = new SvelteSet<string>();

  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;

  const images = $derived(
    (token.tokens ?? [])
      .flatMap((child) => {
        if (!isRecord(child) || child.type !== "mdx" || child.tagName !== "Image") return [];

        const attributes = isRecord(child.attributes) ? child.attributes : {};
        const url = resolveImageUrl(attributes);
        const alt = stringAttr(attributes.alt) ?? "";
        const assetId = stringAttr(attributes.assetId);
        const width = intAttr(attributes.width) ?? 0;
        const height = intAttr(attributes.height) ?? 0;

        return url === undefined
          ? []
          : [
              {
                src: url,
                thumbnailSrc: resolveImageThumbUrl(attributes),
                thumbnailSrcset:
                  assetId === undefined
                    ? undefined
                    : buildAttachmentPictureSources({
                        fileUploadId: assetId,
                        title: stringAttr(attributes.title),
                        variantUrl: attachmentVariantUrl,
                        width,
                        sizes: `${THUMBNAIL_WIDTH}px`,
                      }).srcset,
                thumbnailSizes: `${Math.ceil(Math.max(THUMBNAIL_WIDTH, height > 0 ? (THUMBNAIL_HEIGHT * width) / height : 0))}px`,
                alt,
                width,
                height,
                blurhash: stringAttr(attributes.blurhash),
                external: stringAttr(attributes.assetId) === undefined,
              },
            ];
      })
      .map((image, index, entries) => ({
        ...image,
        id: `${image.src}:${entries.slice(0, index).filter((entry) => entry.src === image.src).length}`,
      })),
  );

  const trackOverflow: Attachment<HTMLDivElement> = (element) => {
    strip = element;

    const measure = () => {
      const maxScrollLeft = element.scrollWidth - element.clientWidth;

      canScrollBack = element.scrollLeft > EDGE_THRESHOLD_PX;
      canScrollForward = element.scrollLeft < maxScrollLeft - EDGE_THRESHOLD_PX;
    };

    const resizeObserver = new ResizeObserver(measure);
    const mutationObserver = new MutationObserver(measure);

    resizeObserver.observe(element);
    mutationObserver.observe(element, { childList: true });
    element.addEventListener("scroll", measure, { passive: true });
    measure();

    return () => {
      strip = undefined;
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      element.removeEventListener("scroll", measure);
    };
  };

  const scrollStrip = (direction: 1 | -1) => {
    if (!strip) return;

    strip.scrollBy({
      left: direction * strip.clientWidth * SCROLL_VIEWPORT_FRACTION,
      behavior: prefersReducedMotion.current ? "instant" : "smooth",
    });
  };
</script>

<ImageGallery>
  {#snippet children(gallery)}
    {#if images.length > 0}
      <div class="relative my-3">
        <div
          class="flex w-full min-w-0 gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&>*]:shrink-0 [&::-webkit-scrollbar]:hidden"
          {@attach trackOverflow}
        >
          {#each images as image, index (image.id)}
            {@const imageAttachment = gallery.attach(
              () => image,
              { openOnClick: () => !failedUrls.has(image.src) },
            )}
            {#if failedUrls.has(image.src)}
              <div
                role="img"
                aria-label={image.alt}
                class="bg-muted border-card-foreground/15 text-muted-foreground flex h-28 w-40 items-center justify-center rounded-lg border"
                {@attach imageAttachment}
              >
                <ImageOff class="size-5" />
              </div>
            {:else}
              <button
                type="button"
                aria-label={image.alt
                  ? m.agents_mdx_gallery_view_image_with_alt({ position: index + 1, alt: image.alt })
                  : m.agents_mdx_gallery_view_image({ position: index + 1 })}
                class="focus-visible:ring-ring focus-visible:ring-offset-background block cursor-zoom-in rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                {@attach imageAttachment}
              >
                <img
                  src={image.thumbnailSrc ?? image.src}
                  srcset={image.thumbnailSrcset}
                  sizes={image.thumbnailSrcset === undefined ? undefined : image.thumbnailSizes}
                  alt={image.alt}
                  loading="lazy"
                  draggable="false"
                  class="bg-muted border-card-foreground/15 h-28 w-40 rounded-lg border object-cover"
                  onerror={() => failedUrls.add(image.src)}
                >
              </button>
            {/if}
          {/each}
        </div>

        {#if canScrollBack}
          <Button
            variant="secondary"
            size="icon"
            class="absolute left-2 top-1/2 size-8 [@media(pointer:coarse)]:size-9 -translate-y-1/2 rounded-full shadow-md"
            aria-label={m.agents_mdx_gallery_scroll_left()}
            onclick={() => scrollStrip(-1)}
          >
            <ChevronLeft class="size-4" />
          </Button>
        {/if}

        {#if canScrollForward}
          <Button
            variant="secondary"
            size="icon"
            class="absolute right-2 top-1/2 size-8 [@media(pointer:coarse)]:size-9 -translate-y-1/2 rounded-full shadow-md"
            aria-label={m.agents_mdx_gallery_scroll_right()}
            onclick={() => scrollStrip(1)}
          >
            <ChevronRight class="size-4" />
          </Button>
        {/if}
      </div>
    {/if}
  {/snippet}
</ImageGallery>
