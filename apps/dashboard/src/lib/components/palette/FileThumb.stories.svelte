<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import FileThumb from "./FileThumb.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/File Thumb",
    component: FileThumb,
    render: template,
    parameters: {
      docs: {
        description: {
          component:
            "Image, PDF and video thumbs load the 320px webp rung from the asset route; videos add a play glyph over the poster. A populated frame needs a running backend, so those stories here reach the icon fallback.",
        },
      },
    },
  });
</script>

{#snippet template(args: ComponentProps<typeof FileThumb>)}
  <div
    class="flex size-8 shrink-0 items-center justify-center overflow-hidden text-muted-foreground"
  >
    <FileThumb {...args} />
  </div>
{/snippet}

<Story
  name="Image, asset route unreachable without a backend"
  args={{
    fileUploadId: "upload-missing-image",
    fileName: "Launch photo.png",
    mimeType: "image/png",
    assetKind: "image",
  }}
/>

<Story
  name="Video with poster, asset route unreachable without a backend"
  args={{
    fileUploadId: "upload-demo-video",
    fileName: "Demo.mp4",
    mimeType: "video/mp4",
    assetKind: "video",
  }}
/>

<Story
  name="Video without poster"
  args={{
    fileUploadId: "upload-missing-video",
    fileName: "Walkthrough.mov",
    mimeType: "video/quicktime",
    assetKind: "video",
  }}
/>

<Story
  name="PDF, asset route unreachable without a backend"
  args={{
    fileUploadId: "upload-brief",
    fileName: "Brief.pdf",
    mimeType: "application/pdf",
    assetKind: "pdf",
  }}
/>

<Story
  name="Text"
  args={{
    fileUploadId: "upload-notes",
    fileName: "Notes.md",
    mimeType: "text/markdown",
    assetKind: "text",
  }}
/>

<Story
  name="Spreadsheet"
  args={{
    fileUploadId: "upload-budget",
    fileName: "Budget.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    assetKind: "spreadsheet",
  }}
/>

<Story
  name="Presentation"
  args={{
    fileUploadId: "upload-deck",
    fileName: "Roadmap.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    assetKind: "presentation",
  }}
/>

<Story
  name="Audio"
  args={{
    fileUploadId: "upload-memo",
    fileName: "Voice memo.m4a",
    mimeType: "audio/mp4",
    assetKind: "audio",
  }}
/>

<Story
  name="Font"
  args={{
    fileUploadId: "upload-typeface",
    fileName: "Display.otf",
    mimeType: "font/otf",
    assetKind: "font",
  }}
/>

<Story
  name="Other file"
  args={{
    fileUploadId: "upload-archive",
    fileName: "Assets.zip",
    mimeType: "application/zip",
    assetKind: "other",
  }}
/>
