<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_SLACK_TEAM_ICON,
    storyExportPart,
    storyImportRow,
  } from "$lib/components/slackImport/story/slackStoryFixtures";
  import SlackImportHomeCard from "./SlackImportHomeCard.svelte";
  import SlackImportHomeCardStory from "./SlackImportHomeCardStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Home card",
    component: SlackImportHomeCard,
  });

  const BASE = storyImportRow({
    wizardStep: "export",
    optionsConfirmedAt: 1,
    announcedAt: 1,
    slackTeamIconUrl: STORY_SLACK_TEAM_ICON,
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
  const REMEMBERING = storyImportRow({
    ...FILES,
    filesStatus: "completed",
    filesDownloaded: 1830,
    memoryStatus: "running",
    memoryUnitsDone: 42,
    memoryUnitsPlanned: 180,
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
    failureCode: "slackAuthRevoked",
  });
  const CIRCLES = [
    { id: "team-group-general", slug: "general", name: "General", emoji: "👋" },
    { id: "team-group-eng", slug: "engineering", name: "Engineering", emoji: "🛠️" },
    { id: "team-group-design", slug: "design", name: "Design", emoji: "🎨" },
  ];
</script>

<Story asChild name="Loading">
  <SlackImportHomeCardStory zero="loading" />
</Story>

<Story asChild name="Error">
  <SlackImportHomeCardStory zero="error" />
</Story>

<Story asChild name="Empty">
  <SlackImportHomeCardStory />
</Story>

<Story asChild name="Awaiting export">
  <SlackImportHomeCardStory row={BASE} />
</Story>

<Story asChild name="Uploading">
  <SlackImportHomeCardStory row={UPLOADING} />
</Story>

<Story asChild name="Importing">
  <SlackImportHomeCardStory row={IMPORTING} />
</Story>

<Story asChild name="Bringing files">
  <SlackImportHomeCardStory row={FILES} />
</Story>

<Story asChild name="Remembering">
  <SlackImportHomeCardStory row={REMEMBERING} />
</Story>

<Story asChild name="Done">
  <SlackImportHomeCardStory row={DONE} circles={CIRCLES} />
</Story>

<Story asChild name="Done with memories">
  <SlackImportHomeCardStory row={DONE_WITH_MEMORIES} circles={CIRCLES} />
</Story>

<Story asChild name="Failed">
  <SlackImportHomeCardStory row={FAILED} />
</Story>
