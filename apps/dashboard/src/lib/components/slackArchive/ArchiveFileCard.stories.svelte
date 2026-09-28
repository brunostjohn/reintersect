<script module lang="ts">
  import type { ArchiveFile } from "./archiveGrouping";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveFileCard from "./ArchiveFileCard.svelte";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import { storyFile } from "./archiveStoryFixtures";

  interface StoryArgs {
    file: ArchiveFile;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/File card",
    component: ArchiveFileCard,
    render: template,
    args: { file: storyFile() },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider>
    <div class="w-[28rem] max-w-full p-3"><ArchiveFileCard file={args.file} /></div>
  </ArchiveStoryProvider>
{/snippet}

<Story name="Waiting for the file" />

<Story
  name="Re-hosted image"
  args={{ file: storyFile({ status: "uploaded", fileUploadId: "upload-story" }) }}
/>

<Story
  name="Document"
  args={{
    file: storyFile({ name: "rollback-notes.pdf", mimetype: "application/pdf", sizeBytes: 91_000 }),
  }}
/>

<Story
  name="Re-hosted document"
  args={{
    file: storyFile({
      name: "rollback-notes.pdf",
      mimetype: "application/pdf",
      sizeBytes: 91_000,
      status: "uploaded",
      fileUploadId: "upload-story-pdf",
    }),
  }}
/>

<Story
  name="Unavailable"
  args={{ file: storyFile({ permalink: null, status: "skipped", mode: "tombstone" }) }}
/>
