<script lang="ts" module>
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import AudioPlayer from "./AudioPlayer.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/AudioPlayer",
    component: AudioPlayer,
    tags: ["autodocs"],
  });

  const fixtureFile = (fixture: (typeof FILE_PREVIEW_FIXTURES)["mp3"]): FilePreviewFile => ({
    id: `story-${fixture.fileName}`,
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    size: fixture.size,
    urls: { inline: fixture.url, content: "direct" },
  });

  const brokenFile: FilePreviewFile = {
    ...fixtureFile(FILE_PREVIEW_FIXTURES.bin),
    id: "story-broken-audio",
    fileName: "broken.mp3",
    mimeType: "audio/mpeg",
  };
</script>

<Story name="Mp3" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <AudioPlayer file={fixtureFile(FILE_PREVIEW_FIXTURES.mp3)} source="read_only" live />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Wav" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <AudioPlayer file={fixtureFile(FILE_PREVIEW_FIXTURES.wav)} source="read_only" live />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="DecodeFailure" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <AudioPlayer file={brokenFile} source="read_only" live />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>
