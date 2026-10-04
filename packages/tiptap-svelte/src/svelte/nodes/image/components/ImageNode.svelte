<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { useImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import { resolveGalleryImage } from "#svelte/nodes/image/gallery/image.ts";
  import { useMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveImage from "./InteractiveImage.svelte";
  import StaticImage from "./StaticImage.svelte";

  const props: Omit<
    ComponentProps<typeof InteractiveImage>,
    "naturalWidth" | "naturalHeight" | "onNaturalSize" | "attachment"
  > = $props();

  const interactive = useRichContentInteractive();
  const gallery = useImageGallery();
  const media = useMediaAdapter();

  let naturalWidth = $state<number | undefined>(undefined);
  let naturalHeight = $state<number | undefined>(undefined);

  const onNaturalSize = (width: number, height: number) => {
    naturalWidth = width;
    naturalHeight = height;
  };

  const galleryAttachment = gallery?.attach(() => resolveGalleryImage(props, media), {
    openOnClick: () => interactive.current,
  });
</script>

{#if interactive.current}
  <InteractiveImage
    {...props}
    {naturalWidth}
    {naturalHeight}
    {onNaturalSize}
    attachment={galleryAttachment}
  />
{:else}
  <StaticImage
    {...props}
    {naturalWidth}
    {naturalHeight}
    {onNaturalSize}
    attachment={galleryAttachment}
  />
{/if}
