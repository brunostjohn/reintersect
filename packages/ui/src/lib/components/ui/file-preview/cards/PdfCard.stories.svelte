<script lang="ts" module>
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import PdfCard from "./PdfCard.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/PdfCard",
    component: PdfCard,
    tags: ["autodocs"],
  });

  const MIB = 1024 * 1024;

  const THUMBNAIL_PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAABACAIAAADTQmMRAAAAWklEQVR42u3UUQ0AIAhFUTqZwBD0j4IpYLIdZ4Dz8S5Rn70AAgICqnOz7wN1gIwaCMilzsnLtAFkQ0AqUxmQylRm1CpTmQ0BqUxlQCpTmVEDqUxlQCpT2ZoNPRCf+JCL9x8RAAAAAElFTkSuQmCC";

  const fixture = FILE_PREVIEW_FIXTURES.pdf;

  const file: FilePreviewFile = {
    id: "story-pdf",
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    size: fixture.size,
    urls: { inline: fixture.url, content: "direct" },
  };

  const thumbnailFile: FilePreviewFile = {
    ...file,
    id: "story-pdf-thumbnail",
    pageCount: 2,
    urls: { inline: `${fixture.url}?thumbnail`, thumbnail: THUMBNAIL_PNG, content: "direct" },
  };

  const largeFile: FilePreviewFile = {
    ...file,
    id: "story-pdf-large",
    size: 50 * MIB,
    urls: { inline: `${fixture.url}?too-large`, content: "direct" },
  };
</script>

<Story name="ServerThumbnail" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ gallery })}
      <PdfCard file={thumbnailFile} source="read_only" live {gallery} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="ClientRender" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ gallery })}
      <PdfCard {file} source="read_only" live {gallery} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="NoThumbnailLarge" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ gallery })}
      <PdfCard file={largeFile} source="read_only" live {gallery} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>
