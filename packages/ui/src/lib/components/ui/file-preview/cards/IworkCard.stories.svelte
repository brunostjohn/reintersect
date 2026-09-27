<script lang="ts" module>
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import IworkCard from "./IworkCard.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/IworkCard",
    component: IworkCard,
    tags: ["autodocs"],
  });

  const { pages, bin } = FILE_PREVIEW_FIXTURES;

  const quickLookFile: FilePreviewFile = {
    id: "story-iwork-pages",
    fileName: pages.fileName,
    mimeType: pages.mimeType,
    size: pages.size,
    urls: { inline: pages.url, content: "direct" },
  };

  const unsupportedFile: FilePreviewFile = {
    id: "story-iwork-unsupported",
    fileName: "Notes.pages",
    mimeType: "application/x-iwork-pages-sffpages",
    size: bin.size,
    urls: { inline: bin.url, content: "direct" },
  };
</script>

<Story name="QuickLookPdf" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ gallery })}
      <IworkCard file={quickLookFile} source="read_only" live {gallery} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Unsupported" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ gallery })}
      <IworkCard file={unsupportedFile} source="read_only" live {gallery} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>
