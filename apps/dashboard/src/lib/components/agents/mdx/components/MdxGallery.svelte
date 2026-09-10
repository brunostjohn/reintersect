<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import ImageOff from "@lucide/svelte/icons/image-off";
  import { Button } from "@reintersect/ui";
  import { prefersReducedMotion } from "svelte/motion";
  import { SvelteSet } from "svelte/reactivity";
  import { intAttr, resolveImageUrl, stringAttr } from "$lib/components/agents/mdx/attrs";
  import { ImageLightbox } from "$lib/components/agents/mdx/lightbox";

  const EDGE_THRESHOLD_PX = 2;
  const SCROLL_VIEWPORT_FRACTION = 0.9;

  interface Props {
    props: Record<string, unknown>;
    token: { tokens?: readonly unknown[] };
  }

  const { token }: Props = $props();

  let strip = $state<HTMLDivElement>();
  let canScrollBack = $state(false);
  let canScrollForward = $state(false);
  let viewerOpen = $state(false);
  let viewerIndex = $state(0);
  let opener = $state<HTMLElement>();
  let keyboard = $state(false);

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

        return url === undefined
          ? []
          : [
              {
                url,
                alt,
                width: intAttr(attributes.width),
                height: intAttr(attributes.height),
                external: stringAttr(attributes.assetId) === undefined,
              },
            ];
      })
      .map((image, index, entries) => ({
        ...image,
        id: `${image.url}:${entries.slice(0, index).filter((entry) => entry.url === image.url).length}`,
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

  const openViewer = (index: number, event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
    opener = event.currentTarget;
    keyboard = event.detail === 0;
    viewerIndex = index;
    viewerOpen = true;
  };
</script>

{#if images.length > 0}
  <div class="relative my-3">
    <div
      class="flex w-full min-w-0 gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&>*]:shrink-0 [&::-webkit-scrollbar]:hidden"
      {@attach trackOverflow}
    >
      {#each images as image, index (index)}
        {#if failedUrls.has(image.url)}
          <div
            role="img"
            data-gallery-image-id={image.id}
            aria-label={image.alt}
            class="bg-muted border-card-foreground/15 text-muted-foreground flex h-28 w-40 items-center justify-center rounded-lg border"
          >
            <ImageOff class="size-5" />
          </div>
        {:else}
          <button
            type="button"
            data-gallery-image-id={image.id}
            aria-label={`View image ${index + 1}${image.alt ? `: ${image.alt}` : ""}`}
            class="focus-visible:ring-ring focus-visible:ring-offset-background block cursor-zoom-in rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            onclick={(event) => openViewer(index, event)}
          >
            <img
              src={image.url}
              alt={image.alt}
              loading="lazy"
              draggable="false"
              class="bg-muted border-card-foreground/15 h-28 w-40 rounded-lg border object-cover"
              onerror={() => failedUrls.add(image.url)}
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
        aria-label="Scroll images left"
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
        aria-label="Scroll images right"
        onclick={() => scrollStrip(1)}
      >
        <ChevronRight class="size-4" />
      </Button>
    {/if}
  </div>

  <ImageLightbox
    {images}
    bind:open={viewerOpen}
    bind:index={viewerIndex}
    container={strip}
    {opener}
    {keyboard}
  />
{/if}
