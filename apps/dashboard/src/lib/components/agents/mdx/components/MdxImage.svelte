<script lang="ts">
  import { StaticImage } from "@reintersect/tiptap-svelte";
  import { intAttr, resolveImageUrl, stringAttr } from "$lib/components/agents/mdx/attrs";
  import { ImageLightbox, originRectOf } from "$lib/components/agents/mdx/lightbox";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const assetId = $derived(stringAttr(attributes.assetId));
  const title = $derived(stringAttr(attributes.title) ?? "");
  const alt = $derived(stringAttr(attributes.alt) ?? "");
  const width = $derived(intAttr(attributes.width));
  const height = $derived(intAttr(attributes.height));

  const httpsSrc = $derived.by(() => {
    const src = stringAttr(attributes.src);

    return src?.startsWith("https://") ? src : undefined;
  });

  const resolvedSrc = $derived(assetId ?? httpsSrc);
  const viewerUrl = $derived(resolveImageUrl(attributes));
  const viewerImages = $derived(viewerUrl === undefined ? [] : [{ url: viewerUrl, alt }]);

  let naturalWidth = $state<number>();
  let naturalHeight = $state<number>();
  let viewerOpen = $state(false);
  let originRect = $state<DOMRect>();

  const onNaturalSize = (loadedWidth: number, loadedHeight: number) => {
    naturalWidth = loadedWidth;
    naturalHeight = loadedHeight;
  };

  const openViewer = (event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
    originRect = originRectOf(event.currentTarget);
    viewerOpen = true;
  };
</script>

{#if resolvedSrc !== undefined}
  <div class="my-3">
    <button
      type="button"
      aria-label={alt ? `View image: ${alt}` : "View image"}
      class="focus-visible:ring-ring focus-visible:ring-offset-background mx-auto block w-fit max-w-full cursor-zoom-in rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
      onclick={openViewer}
    >
      <StaticImage
        src={resolvedSrc}
        {title}
        {alt}
        {width}
        {height}
        {naturalWidth}
        {naturalHeight}
        {onNaturalSize}
      />
    </button>
  </div>

  <ImageLightbox images={viewerImages} bind:open={viewerOpen} {originRect} />
{/if}
