<script module lang="ts">
  import type { ImageAttributes } from "#svelte/nodes/image/gallery/types.ts";

  export type ImageViewBlockStoryMode = "loading" | "error" | "empty" | "populated";

  const STORY_SVG =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='960' height='540' viewBox='0 0 960 540'%3E%3Crect width='960' height='540' fill='%23334155'/%3E%3Cpath d='m0 420 200-180 140 120 170-220 450 340H0Z' fill='%2364748b'/%3E%3Ccircle cx='720' cy='150' r='72' fill='%23fbbf24'/%3E%3C/svg%3E";

  const STORY_ATTRIBUTES = {
    loading: { src: "story-loading-upload", blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" },
    error: { src: "story-missing-upload" },
    empty: { src: null },
    populated: { src: STORY_SVG },
  } satisfies Record<ImageViewBlockStoryMode, ImageAttributes>;
</script>

<script lang="ts">
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { getAllContexts } from "svelte";
  import { provideImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import { Image } from "./extension";

  interface Props {
    mode: ImageViewBlockStoryMode;
  }

  const { mode }: Props = $props();

  provideImageGallery();

  const contexts = new Map(getAllContexts());

  const mountEditor = (element: HTMLDivElement) => {
    const editor = new Editor({
      element,
      editable: true,
      extensions: [StarterKit, Image.configure({ contexts })],
      content: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: {
              ...STORY_ATTRIBUTES[mode],
              title: "landscape.svg",
              alt: "A mountain landscape",
              width: 960,
              height: 540,
            },
          },
          { type: "paragraph" },
        ],
      },
    });

    return () => editor.destroy();
  };
</script>

<div class="min-h-[240px] w-full max-w-2xl rounded-xl bg-background p-4">
  <div {@attach mountEditor}></div>
</div>
