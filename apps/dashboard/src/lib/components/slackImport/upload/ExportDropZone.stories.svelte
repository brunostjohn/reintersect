<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackPanelStoryProvider from "$lib/components/slackImport/story/SlackPanelStoryProvider.svelte";
  import {
    storyExportPart,
    storyImportRow,
  } from "$lib/components/slackImport/story/slackStoryFixtures";
  import ExportDropZone from "./ExportDropZone.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Export drop zone",
    component: ExportDropZone,
  });

  const EMPTY_ROW = storyImportRow({ wizardStep: "export", optionsConfirmedAt: 1 });
  const KEEP_OFF_ROW = storyImportRow({ ...EMPTY_ROW, keepExport: false });
  const PARTS_ROW = storyImportRow({
    ...EMPTY_ROW,
    exportParts: [
      storyExportPart("part-1", "inspected"),
      storyExportPart("part-2", "reserved"),
      { ...storyExportPart("part-3", "failed"), failureCode: "exportWorkspaceMismatch" },
    ],
  });
</script>

<Story asChild name="Loading">
  <SlackPanelStoryProvider zero="loading">
    {#snippet children()}
      <ExportDropZone importId="import-story" />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Error">
  <SlackPanelStoryProvider zero="error">
    {#snippet children()}
      <ExportDropZone importId="import-story" />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Empty">
  <SlackPanelStoryProvider row={EMPTY_ROW}>
    {#snippet children()}
      <ExportDropZone importId="import-story" />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Keep export off">
  <SlackPanelStoryProvider row={KEEP_OFF_ROW}>
    {#snippet children()}
      <ExportDropZone importId="import-story" />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Populated">
  <SlackPanelStoryProvider row={PARTS_ROW}>
    {#snippet children()}
      <ExportDropZone importId="import-story" />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Compact">
  <SlackPanelStoryProvider row={PARTS_ROW}>
    {#snippet children()}
      <ExportDropZone importId="import-story" compact />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>
