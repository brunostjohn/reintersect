<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackPanelStoryProvider from "$lib/components/slackImport/story/SlackPanelStoryProvider.svelte";
  import {
    STORY_PEOPLE,
    storyExportPart,
    storyImportRow,
  } from "$lib/components/slackImport/story/slackStoryFixtures";
  import HandoffPanel from "./HandoffPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Handoff panel",
    component: HandoffPanel,
  });

  const ROW = storyImportRow({
    wizardStep: "export",
    announcedAt: 1,
    optionsConfirmedAt: 1,
    bookmarksImported: 12,
  });
  const EMPTY_ROW = storyImportRow({
    wizardStep: "export",
    optionsConfirmedAt: 1,
    groups: [],
    invitedCount: 0,
  });
  const STALE_RESERVATION_ROW = storyImportRow({
    ...ROW,
    exportParts: [storyExportPart("part-1", "inspected"), storyExportPart("part-2", "reserved")],
  });
  const FAILED_PART_ROW = storyImportRow({
    ...ROW,
    exportParts: [
      storyExportPart("part-1", "inspected"),
      { ...storyExportPart("part-2", "failed"), failureCode: "exportInvalid" },
    ],
  });
  const READY_ROW = storyImportRow({
    ...ROW,
    exportParts: [storyExportPart("part-1", "inspecting"), storyExportPart("part-2", "uploaded")],
  });
  const KEEP_OFF_ROW = storyImportRow({ ...ROW, keepExport: false });
  const WAITING_ROW = storyImportRow({
    ...ROW,
    extrasStatus: "completed",
    bookmarksImported: 14,
    customEmojiImported: 38,
  });
  const EXTRAS_RUNNING_ROW = storyImportRow({ ...ROW, extrasStatus: "running" });
  const READING_ROW = storyImportRow({
    ...WAITING_ROW,
    exportParts: [storyExportPart("part-1", "inspecting")],
  });
  const ALL_DONE_ROW = storyImportRow({
    ...WAITING_ROW,
    messagesStatus: "completed",
    messagesImported: 1204,
    conversationsPromoted: 86,
    exportParts: [storyExportPart("part-1", "imported")],
  });
  const EXPORT_ROW = storyImportRow({
    wizardStep: "export",
    source: "export",
    connectedAt: null,
    optionsConfirmedAt: 1,
    extrasStatus: "skipped",
    messagesStatus: "running",
    exportParts: [storyExportPart("part-1", "importing")],
  });

  const noop = () => undefined;
</script>

<Story asChild name="Loading">
  <SlackPanelStoryProvider zero="loading">
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Error">
  <SlackPanelStoryProvider zero="error">
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Empty">
  <SlackPanelStoryProvider row={EMPTY_ROW}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Populated">
  <SlackPanelStoryProvider row={ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Stopped upload">
  <SlackPanelStoryProvider row={STALE_RESERVATION_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Failed part">
  <SlackPanelStoryProvider row={FAILED_PART_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Ready to start">
  <SlackPanelStoryProvider row={READY_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Keep export off">
  <SlackPanelStoryProvider row={KEEP_OFF_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="From an export">
  <SlackPanelStoryProvider row={EXPORT_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Waiting for the export">
  <SlackPanelStoryProvider row={WAITING_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Reading the export">
  <SlackPanelStoryProvider row={READING_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Extras running">
  <SlackPanelStoryProvider row={EXTRAS_RUNNING_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Everything done">
  <SlackPanelStoryProvider row={ALL_DONE_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Phone width" globals={{ viewport: { value: "mobile2", isRotated: false } }}>
  <SlackPanelStoryProvider row={WAITING_ROW} people={STORY_PEOPLE}>
    {#snippet children(importState, actions)}
      <HandoffPanel {importState} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>
