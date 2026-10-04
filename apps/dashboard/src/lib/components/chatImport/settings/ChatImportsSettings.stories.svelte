<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatImportsSettings from "./ChatImportsSettings.svelte";
  import ImportsStoryProvider from "./ImportsStoryProvider.svelte";
  import {
    STORY_DISCORD_PEOPLE,
    STORY_STARTED_AT,
    storyDeletedPart,
    storyDiscordRow,
    storyHistoryRow,
    storyLatestRow,
    storyPastRow,
    storyStoredPart,
  } from "./importsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Settings imports",
    component: ChatImportsSettings,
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
    failureCode: "authRevoked",
    messagesImported: 1204,
  });
  const CANCELLED = storyLatestRow({ status: "cancelled", wizardStep: "circles" });
  const DISCORD_DONE = storyDiscordRow({
    status: "completed",
    wizardStep: "done",
    completedAt: 1,
    joinedCount: 23,
    invitedCount: 4,
    messagesImported: 41_380,
    conversationsPromoted: 506,
    filesDownloaded: 2210,
    customEmojiImported: 64,
  });
  const DISCORD_OFF = storyDiscordRow({
    status: "completed",
    wizardStep: "done",
    completedAt: 1,
    joinedCount: 23,
    joinLinkDisabledAt: STORY_STARTED_AT + 4 * 86_400_000,
    messagesImported: 41_380,
  });
  const MIXED = [storyHistoryRow(DISCORD_DONE), storyHistoryRow(COMPLETED), ...PAST];
</script>

<Story asChild name="Loading">
  <ImportsStoryProvider zero="loading">
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Error">
  <ImportsStoryProvider zero="error">
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Empty">
  <ImportsStoryProvider>
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Setup in progress">
  <ImportsStoryProvider latest={IN_SETUP} history={[storyHistoryRow(IN_SETUP)]}>
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Importing with a stored export">
  <ImportsStoryProvider latest={IMPORTING} history={[storyHistoryRow(IMPORTING)]}>
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Slack only history">
  <ImportsStoryProvider latest={COMPLETED} history={[storyHistoryRow(COMPLETED), ...PAST]}>
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Failed">
  <ImportsStoryProvider latest={FAILED} history={[storyHistoryRow(FAILED)]}>
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Cancelled on a phone">
  <ImportsStoryProvider latest={CANCELLED} history={[storyHistoryRow(CANCELLED)]} width="phone">
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Discord import with join link">
  <ImportsStoryProvider
    latest={DISCORD_DONE}
    history={[storyHistoryRow(DISCORD_DONE)]}
    people={STORY_DISCORD_PEOPLE}
  >
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Discord join link turned off">
  <ImportsStoryProvider latest={DISCORD_OFF} history={[storyHistoryRow(DISCORD_OFF)]}>
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Mixed history of both providers">
  <ImportsStoryProvider latest={DISCORD_DONE} history={MIXED} people={STORY_DISCORD_PEOPLE}>
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Mixed history on a phone">
  <ImportsStoryProvider
    latest={DISCORD_DONE}
    history={MIXED}
    people={STORY_DISCORD_PEOPLE}
    width="phone"
  >
    {#snippet children()}
      <ChatImportsSettings />
    {/snippet}
  </ImportsStoryProvider>
</Story>
