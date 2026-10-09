<script lang="ts">
  import { intAttr, stringAttr } from "@reintersect/agent-markdown-svelte";
  import {
    resolveImageThumbUrl,
    resolveImageUrl,
  } from "@reintersect/agent-markdown-svelte/imageAttrs";
  import { m } from "@reintersect/copy/messages";
  import { StaticImage } from "@reintersect/tiptap-svelte";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const assetId = $derived(stringAttr(attributes.assetId));
  const title = $derived(stringAttr(attributes.title) ?? "");
  const alt = $derived(stringAttr(attributes.alt) ?? "");
  const width = $derived(intAttr(attributes.width));
  const height = $derived(intAttr(attributes.height));
  const blurhash = $derived(stringAttr(attributes.blurhash));

  const httpsSrc = $derived.by(() => {
    const src = stringAttr(attributes.src);

    return src?.startsWith("https://") ? src : undefined;
  });

  const resolvedSrc = $derived(assetId ?? httpsSrc);
  const viewerUrl = $derived(resolveImageUrl(attributes));
  const thumbnailUrl = $derived(resolveImageThumbUrl(attributes));
  let naturalWidth = $state<number>();
  let naturalHeight = $state<number>();

  const image = $derived(
    viewerUrl === undefined
      ? undefined
      : {
          src: viewerUrl,
          thumbnailSrc: thumbnailUrl,
          alt,
          width: width ?? 0,
          height: height ?? 0,
          blurhash,
          external: assetId === undefined,
        },
  );

  const onNaturalSize = (loadedWidth: number, loadedHeight: number) => {
    naturalWidth = loadedWidth;
    naturalHeight = loadedHeight;
  };
</script>

<ImageGallery>
  {#snippet children(gallery)}
    {#if resolvedSrc !== undefined}
      <div class="my-3">
        <button
          type="button"
          aria-label={alt ? m.common_a11y_view_image_with_alt({ alt }) : m.common_a11y_view_image()}
          class="focus-visible:ring-ring focus-visible:ring-offset-background mx-auto block w-fit max-w-full cursor-zoom-in rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          {@attach gallery.attach(() => image)}
        >
          <StaticImage
            src={resolvedSrc}
            {title}
            {alt}
            {width}
            {height}
            {blurhash}
            {naturalWidth}
            {naturalHeight}
            {onNaturalSize}
          />
        </button>
      </div>
    {/if}
  {/snippet}
</ImageGallery>
