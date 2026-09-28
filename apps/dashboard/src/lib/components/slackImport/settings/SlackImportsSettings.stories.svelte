<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImportsStoryProvider from "./ImportsStoryProvider.svelte";
  import {
    storyDeletedPart,
    storyHistoryRow,
    storyLatestRow,
    storyPastRow,
    storyStoredPart,
  } from "./importsStoryFixtures";
  import SlackImportsSettings from "./SlackImportsSettings.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Settings imports",
    component: SlackImportsSettings,
  });

  const IN_SETUP = storyLatestRow({ wizardStep: "people" });
  const IMPORTING = storyLatestRow({
    source: "export",
    wizardStep: "export",
    messagesStatus: "running",
    messagesImported: 4210,
    threadsImported: 380,
    invitedCount: 14,
    exportParts: [
      storyStoredPart({ id: "1", status: "imported" }),
      storyStoredPart({ id: "2", status: "inspecting" }),
    ],
  });
  const COMPLETED = storyLatestRow({
    source: "export",
    status: "completed",
    wizardStep: "done",
    completedAt: 1,
    keepExport: false,
    invitedCount: 14,
    messagesImported: 18_240,
    conversationsPromoted: 312,
    filesDownloaded: 960,
    customEmojiImported: 38,
    bookmarksImported: 22,
    dmMessagesImported: 1400,
    avatarsImported: 17,
    exportParts: [storyDeletedPart("1"), storyDeletedPart("2")],
  });
  const PAST = [
    storyPastRow("import-cancelled", { status: "cancelled", source: "export" }),
    storyPastRow("import-failed", { status: "failed", messagesImported: 820 }),
  ];
  const FAILED = storyLatestRow({
    wizardStep: "export",
    status: "failed",
    failedStage: "files",
    failureCode: "slackAuthRevoked",
    messagesImported: 1204,
  });
  const CANCELLED = storyLatestRow({ status: "cancelled", wizardStep: "circles" });
</script>

<Story asChild name="Loading">
  <ImportsStoryProvider zero="loading">
    {#snippet children()}
      <SlackImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Error">
  <ImportsStoryProvider zero="error">
    {#snippet children()}
      <SlackImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Empty">
  <ImportsStoryProvider>
    {#snippet children()}
      <SlackImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Setup in progress">
  <ImportsStoryProvider latest={IN_SETUP} history={[storyHistoryRow(IN_SETUP)]}>
    {#snippet children()}
      <SlackImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Importing with a stored export">
  <ImportsStoryProvider latest={IMPORTING} history={[storyHistoryRow(IMPORTING)]}>
    {#snippet children()}
      <SlackImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Finished with earlier imports">
  <ImportsStoryProvider latest={COMPLETED} history={[storyHistoryRow(COMPLETED), ...PAST]}>
    {#snippet children()}
      <SlackImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Failed">
  <ImportsStoryProvider latest={FAILED} history={[storyHistoryRow(FAILED)]}>
    {#snippet children()}
      <SlackImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Cancelled on a phone">
  <ImportsStoryProvider latest={CANCELLED} history={[storyHistoryRow(CANCELLED)]} width="phone">
    {#snippet children()}
      <SlackImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>
