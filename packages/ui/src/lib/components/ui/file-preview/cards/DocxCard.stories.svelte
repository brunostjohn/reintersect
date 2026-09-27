<script lang="ts" module>
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import DocxCard from "./DocxCard.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/DocxCard",
    component: DocxCard,
    tags: ["autodocs"],
  });

  const MIB = 1024 * 1024;

  interface Fixture {
    url: string;
    fileName: string;
    mimeType: string;
    size: number;
  }

  const fixtureFile = (fixture: Fixture, id: string): FilePreviewFile => ({
    id,
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    size: fixture.size,
    urls: { inline: fixture.url, content: "direct" },
  });

  const docx = fixtureFile(FILE_PREVIEW_FIXTURES.docx, "story-docx");
  const odt = fixtureFile(FILE_PREVIEW_FIXTURES.odt, "story-odt");

  const largeFile: FilePreviewFile = {
    ...docx,
    id: "story-docx-large",
    size: 50 * MIB,
    urls: { inline: `${docx.urls.inline}?too-large`, content: "direct" },
  };

  const staticFile: FilePreviewFile = {
    ...docx,
    id: "story-docx-static",
    urls: { inline: `${docx.urls.inline}?static`, content: "direct" },
  };
</script>

<Story name="Docx" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocxCard file={docx} source="read_only" live />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Odt" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocxCard file={odt} source="read_only" live />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="TooLarge" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocxCard file={largeFile} source="read_only" live />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Static" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocxCard file={staticFile} source="read_only" live={false} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>
