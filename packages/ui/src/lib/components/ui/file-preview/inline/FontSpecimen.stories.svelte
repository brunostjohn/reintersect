<script lang="ts" module>
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import FontSpecimen from "./FontSpecimen.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/FontSpecimen",
    component: FontSpecimen,
    tags: ["autodocs"],
  });

  const fixtureFile = (fixture: (typeof FILE_PREVIEW_FIXTURES)["ttf"]): FilePreviewFile => ({
    id: `story-${fixture.fileName.replace(".", "-")}`,
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    size: fixture.size,
    urls: { inline: fixture.url, content: "direct" },
  });
</script>

<Story name="Static" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <FontSpecimen file={fixtureFile(FILE_PREVIEW_FIXTURES.ttf)} source="read_only" live />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Variable" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <FontSpecimen file={fixtureFile(FILE_PREVIEW_FIXTURES.woff2)} source="read_only" live />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>
