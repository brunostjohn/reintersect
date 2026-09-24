<script lang="ts" module>
  import type { GalleryImage } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { ImageGallery } from "./context.svelte.ts";
  import GalleryViewer from "./GalleryViewer.svelte";

  const { Story } = defineMeta({
    title: "ImageGallery/GalleryViewer",
    component: GalleryViewer,
    tags: ["autodocs"],
  });

  const svgUrl = (fill: string, label: string, width: number, height: number) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${fill}"/><text x="50%" y="50%" font-family="sans-serif" font-size="${Math.round(height / 8)}" text-anchor="middle" dominant-baseline="middle" fill="#fff">${label}</text></svg>`,
    )}`;

  const slide = (fill: string, label: string) => svgUrl(fill, `${label} slide 2560`, 2560, 1600);
  const strip = (fill: string, label: string) => svgUrl(fill, `${label} strip 320`, 320, 200);

  const populatedImages: readonly GalleryImage[] = [
    {
      src: slide("#4f46e5", "One"),
      thumbnailSrc: strip("#0ea5e9", "One"),
      alt: "First image",
      width: 2560,
      height: 1600,
    },
    {
      src: slide("#be123c", "Two"),
      thumbnailSrc: strip("#f97316", "Two"),
      alt: "Second image",
      width: 2560,
      height: 1600,
    },
    {
      src: slide("#15803d", "Three"),
      thumbnailSrc: strip("#a3e635", "Three"),
      alt: "Third image",
      width: 2560,
      height: 1600,
    },
  ];

  const singleImages: readonly GalleryImage[] = [
    {
      src: slide("#7c3aed", "Single"),
      thumbnailSrc: strip("#c084fc", "Single"),
      alt: "Single image",
      width: 2560,
      height: 1600,
    },
  ];

  const unknownDimensionImages: readonly GalleryImage[] = [
    {
      src: slide("#0f766e", "Probed"),
      thumbnailSrc: strip("#2dd4bf", "Probed"),
      alt: "Image without stored dimensions",
      width: 0,
      height: 0,
    },
  ];

  const failingImages: readonly GalleryImage[] = [
    {
      src: "https://invalid.example/missing-slide.webp",
      thumbnailSrc: strip("#b45309", "Broken"),
      alt: "Image whose slide fails",
      width: 0,
      height: 0,
    },
    {
      src: slide("#1d4ed8", "Healthy"),
      thumbnailSrc: strip("#60a5fa", "Healthy"),
      alt: "Image that loads",
      width: 2560,
      height: 1600,
    },
  ];

  const populatedGallery = new ImageGallery("read_only");
  const singleGallery = new ImageGallery("read_only");
  const unknownDimensionGallery = new ImageGallery("read_only");
  const failingGallery = new ImageGallery("read_only");
</script>

{#snippet host(gallery: ImageGallery, images: readonly GalleryImage[])}
  <div class="flex flex-wrap gap-3">
    {#each images as image (image.src)}
      <button
        type="button"
        class="overflow-hidden rounded-lg"
        {@attach gallery.attach(() => image)}
      >
        <img src={image.thumbnailSrc ?? image.src} alt={image.alt} class="h-24 w-40 object-cover">
      </button>
    {/each}
  </div>
  {#if gallery.request}
    <GalleryViewer
      images={gallery.images}
      request={gallery.request}
      onclose={() => gallery.close()}
      showCaption
    />
  {/if}
{/snippet}

<Story name="Populated" asChild> {@render host(populatedGallery, populatedImages)} </Story>

<Story name="Single image" asChild> {@render host(singleGallery, singleImages)} </Story>

<Story name="Unknown dimensions" asChild>
  {@render host(unknownDimensionGallery, unknownDimensionImages)}
</Story>

<Story name="Failing slide" asChild> {@render host(failingGallery, failingImages)} </Story>
