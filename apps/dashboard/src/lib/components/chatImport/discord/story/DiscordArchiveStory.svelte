<script lang="ts">
  import type { DiscordExportFailure } from "$lib/components/chatImport/discord/types";
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import { onMount } from "svelte";
  import DiscordConnectPanel from "$lib/components/chatImport/discord/connect/DiscordConnectPanel.svelte";
  import SlackPanelStoryProvider from "$lib/components/chatImport/story/SlackPanelStoryProvider.svelte";
  import ExportDropZone from "$lib/components/chatImport/upload/ExportDropZone.svelte";
  import { exportUploads } from "$lib/components/chatImport/upload/exportUploads.svelte";

  interface Props {
    row: ChatImportRow;
    failure?: DiscordExportFailure | null;
    files?: ReadonlyArray<File>;
  }

  const { row, failure = null, files = [] }: Props = $props();

  const noop = () => undefined;

  onMount(() => {
    if (files.length === 0) return;

    exportUploads.add({
      importId: row.id,
      provider: "discord",
      files,
      serverParts: row.exportParts,
    });
  });
</script>

<SlackPanelStoryProvider {row}>
  <DiscordConnectPanel
    view={{ kind: "export", importId: row.id, failure }}
    onUploadInstead={noop}
    onConnectInstead={noop}
  >
    {#snippet exportZone(importId)}
      <ExportDropZone {importId} provider="discord" />
    {/snippet}
  </DiscordConnectPanel>
</SlackPanelStoryProvider>
