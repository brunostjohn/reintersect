<script module lang="ts">
  import type { ImageAttributes } from "#svelte/nodes/image/gallery/types.ts";

  export type ImageRendererStoryMode = "loading" | "error" | "empty" | "populated" | "uploaded";

  const STORY_SVG =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='960' height='540' viewBox='0 0 960 540'%3E%3Crect width='960' height='540' fill='%23334155'/%3E%3Cpath d='m0 420 200-180 140 120 170-220 450 340H0Z' fill='%2364748b'/%3E%3Ccircle cx='720' cy='150' r='72' fill='%23fbbf24'/%3E%3C/svg%3E";

  const STORY_ATTRIBUTES = {
    loading: { src: "story-loading-upload", blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" },
    error: { src: "story-missing-upload" },
    empty: { src: null },
    populated: { src: STORY_SVG },
    uploaded: { src: "storyupload" },
  } satisfies Record<ImageRendererStoryMode, ImageAttributes>;
</script>

<script lang="ts">
  import { provideImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import { setMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveImage from "./InteractiveImage.svelte";
  import StaticImage from "./StaticImage.svelte";

  interface Props {
    mode: ImageRendererStoryMode;
    renderer: "static" | "interactive";
  }

  const { mode, renderer }: Props = $props();

  setRichContentInteractive(() => renderer === "interactive");
  setMediaAdapter({
    variantUrl: () => STORY_SVG,
    imageUrl: () => STORY_SVG,
    fileUrl: () => undefined,
    fileContent: "direct",
  });
  provideImageGallery();

  const attributes = $derived({
    ...STORY_ATTRIBUTES[mode],
    title: "landscape.svg",
    alt: "A mountain landscape",
    width: 960,
    height: 540,
  });
</script>

<div class="w-full max-w-2xl rounded-xl bg-background p-4">
  {#key mode}
    {#if renderer === "interactive"}
      <InteractiveImage {...attributes} />
    {:else}
      <StaticImage {...attributes} />
    {/if}
  {/key}
</div>
