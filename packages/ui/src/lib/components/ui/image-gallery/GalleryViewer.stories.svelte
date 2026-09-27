<script lang="ts" module>
  import type { GalleryImage } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Effect } from "effect";
  import { ImageGallery } from "./context.svelte.ts";
  import GalleryOpenOriginal from "./GalleryOpenOriginal.svelte";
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

  interface StoryDocumentOptions {
    fileId: string;
    snapshot?: string;
    renderDelay: `${number} millis`;
  }

  const pageFills = ["#1e3a8a", "#9d174d", "#065f46"];
  const cardSnapshot = svgUrl(pageFills[0] ?? "#1e3a8a", "Page 1", 306, 396);

  const storyDocument = ({ fileId, snapshot, renderDelay }: StoryDocumentOptions) => {
    const pages = $state<GalleryImage[]>(
      pageFills.map((fill, index) => ({
        src: "",
        placeholderSrc: index === 0 ? snapshot : undefined,
        alt: `Page ${index + 1}`,
        width: 1224,
        height: 1584,
        document: {
          fileId,
          fileName: "Quarterly report.pdf",
          kind: "pdf",
          page: index,
          pageCount: pageFills.length,
        },
        render: () =>
          Effect.sleep(renderDelay).pipe(
            Effect.andThen(() => {
              const page = pages[index];
              if (!page) return;
              page.src = svgUrl(fill, `Page ${index + 1}`, 1224, 1584);
              page.revision = "rendered";
            }),
          ),
        requestThumbnail: () => {
          const page = pages[index];
          if (!page || page.thumbnailSrc) return;
          page.thumbnailSrc = svgUrl(fill, `${index + 1}`, 153, 198);
        },
      })),
    );
    return pages;
  };

  const documentPages = storyDocument({
    fileId: "story-document",
    snapshot: cardSnapshot,
    renderDelay: "600 millis",
  });
  const pendingDocumentPages = storyDocument({
    fileId: "story-pending-document",
    renderDelay: "2500 millis",
  });

  const populatedGallery = new ImageGallery("read_only");
  const singleGallery = new ImageGallery("read_only");
  const unknownDimensionGallery = new ImageGallery("read_only");
  const failingGallery = new ImageGallery("read_only");
  const documentGallery = new ImageGallery("read_only");
  const pendingDocumentGallery = new ImageGallery("read_only");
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

{#snippet documentHost(gallery: ImageGallery, pages: readonly GalleryImage[], snapshot?: string)}
  <button
    type="button"
    class="bg-muted relative aspect-[3/2] w-72 overflow-hidden rounded-lg border"
    aria-label="Open Quarterly report.pdf"
    {@attach gallery.attachDocument(() => pages)}
  >
    {#if snapshot}
      <img src={snapshot} alt="" class="size-full object-cover object-top">
    {/if}
  </button>
  {#if gallery.request}
    <GalleryViewer
      images={gallery.images}
      request={gallery.request}
      onclose={() => gallery.close()}
    >
      {#snippet actions()}
        <GalleryOpenOriginal href="https://example.com/quarterly-report.pdf" />
      {/snippet}
    </GalleryViewer>
  {/if}
{/snippet}

<Story name="Document" asChild>
  {@render documentHost(documentGallery, documentPages, cardSnapshot)}
</Story>

<Story name="Document without snapshot" asChild>
  {@render documentHost(pendingDocumentGallery, pendingDocumentPages)}
</Story>
