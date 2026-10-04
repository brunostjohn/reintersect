<script module lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { ArchiveFile } from "./archiveGrouping";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveFileCard from "./ArchiveFileCard.svelte";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import { storyFile } from "./archiveStoryFixtures";

  interface StoryArgs {
    file: ArchiveFile;
    provider: ChatImportProvider;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/File card",
    component: ArchiveFileCard,
    render: template,
    args: { file: storyFile(), provider: "slack" },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider>
    <div class="w-[28rem] max-w-full p-3">
      <ArchiveFileCard file={args.file} provider={args.provider} />
    </div>
  </ArchiveStoryProvider>
{/snippet}

<Story name="Waiting for the file" />

<Story
  name="Re-hosted image that fails to load"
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

<Story
  name="Discord file that did not come over"
  args={{
    provider: "discord",
    file: storyFile({
      name: "crash-log.txt",
      mimetype: "text/plain",
      sizeBytes: 12_400,
      permalink: null,
      status: "failed",
    }),
  }}
/>
