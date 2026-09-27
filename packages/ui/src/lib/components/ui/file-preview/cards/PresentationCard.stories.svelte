<script lang="ts" module>
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import PresentationCard from "./PresentationCard.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/PresentationCard",
    component: PresentationCard,
    tags: ["autodocs"],
  });

  const MIB = 1024 * 1024;

  const fixture = FILE_PREVIEW_FIXTURES.pptx;

  const file: FilePreviewFile = {
    id: "story-presentation",
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    size: fixture.size,
    urls: { inline: fixture.url, content: "direct" },
  };

  const largeFile: FilePreviewFile = {
    ...file,
    id: "story-presentation-large",
    size: 50 * MIB,
    urls: { inline: `${fixture.url}?too-large`, content: "direct" },
  };
</script>

<Story name="Ready" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ gallery })}
      <PresentationCard {file} source="read_only" live {gallery} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Static" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ gallery })}
      <PresentationCard {file} source="read_only" live={false} {gallery} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="TooLarge" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ gallery })}
      <PresentationCard file={largeFile} source="read_only" live {gallery} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>
