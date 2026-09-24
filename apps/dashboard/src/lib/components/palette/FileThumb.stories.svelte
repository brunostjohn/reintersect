<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import FileThumb from "./FileThumb.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/File Thumb",
    component: FileThumb,
    parameters: {
      docs: {
        description: {
          component:
            "Image thumbs load the 320px webp rung from the asset route. A populated frame needs a running backend, so image stories here reach the icon fallback.",
        },
      },
    },
  });
</script>

<Story name="Image, asset route unreachable without a backend">
  <div
    class="flex size-8 shrink-0 items-center justify-center overflow-hidden text-muted-foreground"
  >
    <FileThumb fileUploadId="upload-missing-image" assetKind="image" />
  </div>
</Story>

<Story name="PDF">
  <div
    class="flex size-8 shrink-0 items-center justify-center overflow-hidden text-muted-foreground"
  >
    <FileThumb fileUploadId="upload-brief" assetKind="pdf" />
  </div>
</Story>

<Story name="Text">
  <div
    class="flex size-8 shrink-0 items-center justify-center overflow-hidden text-muted-foreground"
  >
    <FileThumb fileUploadId="upload-notes" assetKind="text" />
  </div>
</Story>

<Story name="Other file">
  <div
    class="flex size-8 shrink-0 items-center justify-center overflow-hidden text-muted-foreground"
  >
    <FileThumb fileUploadId="upload-archive" assetKind="other" />
  </div>
</Story>
