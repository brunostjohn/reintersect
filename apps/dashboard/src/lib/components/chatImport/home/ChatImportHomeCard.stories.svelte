<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { storyDiscordExportPart } from "$lib/components/chatImport/discord/story/discordConnectStoryFixtures";
  import {
    STORY_SLACK_TEAM_ICON,
    storyExportPart,
    storyImportRow,
  } from "$lib/components/chatImport/story/slackStoryFixtures";
  import ChatImportHomeCard from "./ChatImportHomeCard.svelte";
  import ChatImportHomeCardStory from "./ChatImportHomeCardStory.svelte";
  import { storyDiscordArchiveRow, storyDiscordImportRow } from "./discordImportFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Home card",
    component: ChatImportHomeCard,
  });

  const BASE = storyImportRow({
    wizardStep: "export",
    optionsConfirmedAt: 1,
    announcedAt: 1,
    sourceWorkspaceIconUrl: STORY_SLACK_TEAM_ICON,
  });
  const PROMOTED_GROUPS = BASE.groups.map((group) => ({
    ...group,
    promotionCompletedAt: 1,
    channels: group.channels.map((channel) => ({ ...channel, messagesImported: 400 })),
  }));
  const UPLOADING = storyImportRow({
    ...BASE,
    exportParts: [storyExportPart("part-1", "uploaded"), storyExportPart("part-2", "reserved")],
  });
  const IMPORTING = storyImportRow({
    ...BASE,
    messagesStatus: "running",
    messagesImported: 1204,
    threadsImported: 88,
    exportParts: [storyExportPart("part-1", "importing")],
  });
  const FILES = storyImportRow({
    ...BASE,
    messagesStatus: "completed",
    filesStatus: "running",
    messagesImported: 1204,
    threadsImported: 88,
    filesDownloaded: 412,
    filesTotal: 1830,
    filesEstimatedEndAt: Date.now() + 3 * 60 * 60 * 1000,
    groups: PROMOTED_GROUPS,
    exportParts: [storyExportPart("part-1", "imported")],
  });
  const DONE = storyImportRow({
    ...FILES,
    status: "completed",
    filesStatus: "completed",
    filesDownloaded: 1830,
    conversationsPromoted: 88,
    customEmojiImported: 120,
    customEmojiSkipped: 3,
    dmMessagesImported: 1530,
    dmConversationsImported: 24,
  });
  const DONE_REMEMBERING = storyImportRow({
    ...DONE,
    memoryStatus: "running",
    memoryUnitsDone: 42,
    memoryUnitsPlanned: 180,
    memoriesImported: 96,
  });
  const DONE_WITH_MEMORIES = storyImportRow({
    ...DONE,
    memoryStatus: "completed",
    memoryUnitsDone: 180,
    memoryUnitsPlanned: 180,
    memoriesImported: 214,
  });
  const FAILED = storyImportRow({
    ...FILES,
    status: "failed",
    filesStatus: "failed",
    failedStage: "files",
    failureCode: "authRevoked",
  });
  const DISCORD_BASE = storyDiscordImportRow({
    wizardStep: "export",
    optionsConfirmedAt: 1,
    announcedAt: 1,
  });
  const DISCORD_READING = storyDiscordImportRow({
    ...DISCORD_BASE,
    messagesStatus: "running",
    historyChannelsDone: 12,
    historyChannelsTotal: 40,
    messagesImported: 6420,
    filesStatus: "running",
    filesDownloaded: 210,
    filesTotal: 940,
  });
  const DISCORD_FILES = storyDiscordImportRow({
    ...DISCORD_READING,
    messagesStatus: "completed",
    historyChannelsDone: 40,
    filesDownloaded: 612,
    filesEstimatedEndAt: Date.now() + 40 * 60 * 1000,
  });
  const DISCORD_PROMOTING = storyDiscordImportRow({
    ...DISCORD_FILES,
    filesStatus: "completed",
    filesDownloaded: 940,
    threadsImported: 214,
  });
  const DISCORD_DONE = storyDiscordImportRow({
    ...DISCORD_PROMOTING,
    status: "completed",
    groups: PROMOTED_GROUPS,
    conversationsPromoted: 214,
    customEmojiImported: 24,
    memoriesImported: 96,
    botLeftAt: 1,
  });
  const DISCORD_BOT_REMOVED = storyDiscordImportRow({
    ...DISCORD_READING,
    status: "failed",
    messagesStatus: "failed",
    failedStage: "messages",
    failureCode: "botRemoved",
  });
  const DISCORD_ARCHIVE_UPLOADING = storyDiscordArchiveRow({
    wizardStep: "export",
    optionsConfirmedAt: 1,
    exportParts: [
      storyDiscordExportPart("part-1", "uploaded", { importId: BASE.id }),
      storyDiscordExportPart("part-2", "reserved", { importId: BASE.id }),
    ],
  });
  const CIRCLES = [
    { id: "team-group-general", slug: "general", name: "General", emoji: "👋" },
    { id: "team-group-eng", slug: "engineering", name: "Engineering", emoji: "🛠️" },
    { id: "team-group-design", slug: "design", name: "Design", emoji: "🎨" },
  ];
</script>

<Story asChild name="Loading">
  <ChatImportHomeCardStory zero="loading" />
</Story>

<Story asChild name="Error">
  <ChatImportHomeCardStory zero="error" />
</Story>

<Story asChild name="Empty">
  <ChatImportHomeCardStory />
</Story>

<Story asChild name="Awaiting export">
  <ChatImportHomeCardStory row={BASE} />
</Story>

<Story asChild name="Uploading">
  <ChatImportHomeCardStory row={UPLOADING} />
</Story>

<Story asChild name="Importing">
  <ChatImportHomeCardStory row={IMPORTING} />
</Story>

<Story asChild name="Bringing files">
  <ChatImportHomeCardStory row={FILES} />
</Story>

<Story asChild name="Done">
  <ChatImportHomeCardStory row={DONE} circles={CIRCLES} />
</Story>

<Story asChild name="Done, still remembering">
  <ChatImportHomeCardStory row={DONE_REMEMBERING} circles={CIRCLES} />
</Story>

<Story asChild name="Done with memories">
  <ChatImportHomeCardStory row={DONE_WITH_MEMORIES} circles={CIRCLES} />
</Story>

<Story asChild name="Done, passport ready">
  <ChatImportHomeCardStory row={DONE_WITH_MEMORIES} circles={CIRCLES} passportEligible />
</Story>

<Story asChild name="Failed">
  <ChatImportHomeCardStory row={FAILED} />
</Story>

<Story asChild name="Discord, reading history">
  <ChatImportHomeCardStory row={DISCORD_READING} />
</Story>

<Story asChild name="Discord, bringing files">
  <ChatImportHomeCardStory row={DISCORD_FILES} />
</Story>

<Story asChild name="Discord, promoting">
  <ChatImportHomeCardStory row={DISCORD_PROMOTING} />
</Story>

<Story asChild name="Discord, done">
  <ChatImportHomeCardStory row={DISCORD_DONE} circles={CIRCLES} />
</Story>

<Story asChild name="Discord, done, passport ready">
  <ChatImportHomeCardStory row={DISCORD_DONE} circles={CIRCLES} passportEligible />
</Story>

<Story
  asChild
  name="Discord, done, passport ready at phone width"
  globals={{ viewport: { value: "mobile2", isRotated: false } }}
>
  <ChatImportHomeCardStory row={DISCORD_DONE} circles={CIRCLES} passportEligible />
</Story>

<Story asChild name="Discord, bot removed">
  <ChatImportHomeCardStory row={DISCORD_BOT_REMOVED} />
</Story>

<Story asChild name="Discord, archive uploading">
  <ChatImportHomeCardStory row={DISCORD_ARCHIVE_UPLOADING} />
</Story>

<Story
  asChild
  name="Discord, reading history at phone width"
  globals={{ viewport: { value: "mobile2", isRotated: false } }}
>
  <ChatImportHomeCardStory row={DISCORD_READING} />
</Story>
