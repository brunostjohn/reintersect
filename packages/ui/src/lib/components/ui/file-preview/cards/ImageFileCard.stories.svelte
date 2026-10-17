<script module lang="ts">
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImageFileCard from "./ImageFileCard.svelte";

  const detailImage = (width: number) => {
    const height = (width * 9) / 16;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="#f8fafc"/><rect width="1920" height="120" fill="#4c1d95"/><g font-family="sans-serif"><text x="64" y="80" font-size="48" fill="white">Image detail</text><text x="64" y="240" font-size="40" fill="#0f172a">Small text stays readable on high-density screens.</text><text x="64" y="320" font-size="32" fill="#334155">The browser selects a source for the rendered tile.</text></g><path d="M64 400H1856M64 440H1856M64 480H1856" stroke="#64748b" stroke-width="3"/></svg>`;

    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  };

  const file: FilePreviewFile = {
    id: "image-detail",
    fileName: "screenshot.png",
    mimeType: "image/png",
    size: 590_655,
    width: 1920,
    height: 1080,
    urls: {
      inline: detailImage(1920),
      thumbnail: detailImage(320),
      thumbnailSrcSet: [320, 768, 1536]
        .map((width) => `${detailImage(width)} ${width}w`)
        .join(", "),
    },
  };

  const { Story } = defineMeta({
    title: "File preview/Image card",
    component: ImageFileCard,
    args: { file, live: false },
  });
</script>

<Story name="Responsive image detail" />

<Story name="Phone" globals={{ viewport: { value: "mobile1", isRotated: false } }} />

<Story
  name="Direct preview"
  args={{ file: { ...file, urls: { inline: detailImage(1920), content: "direct" } } }}
/>
