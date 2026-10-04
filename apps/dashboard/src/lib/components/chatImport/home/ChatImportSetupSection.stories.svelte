<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    storyExportPart,
    storyImportRow,
  } from "$lib/components/chatImport/story/slackStoryFixtures";
  import ChatImportHomeCardStory from "./ChatImportHomeCardStory.svelte";
  import { storyDiscordImportRow } from "./discordImportFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Home setup section",
    component: ChatImportHomeCardStory,
    args: { surface: "setup" },
  });

  const SLACK_IMPORTING = storyImportRow({
    wizardStep: "export",
    optionsConfirmedAt: 1,
    messagesStatus: "running",
    messagesImported: 1204,
    threadsImported: 88,
    exportParts: [storyExportPart("part-1", "importing")],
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
  });
  const PROMOTED_GROUPS = DISCORD_BASE.groups.map((group) => ({
    ...group,
    promotionCompletedAt: 1,
    channels: group.channels.map((channel) => ({ ...channel, messagesImported: 400 })),
  }));
  const DISCORD_DONE = storyDiscordImportRow({
    ...DISCORD_BASE,
    status: "completed",
    messagesStatus: "completed",
    filesStatus: "completed",
    messagesImported: 6420,
    conversationsPromoted: 214,
    filesDownloaded: 940,
    memoriesImported: 96,
    groups: PROMOTED_GROUPS,
  });
  const DISCORD_FAILED = storyDiscordImportRow({
    ...DISCORD_READING,
    status: "failed",
    messagesStatus: "failed",
    failedStage: "messages",
    failureCode: "botRemoved",
  });
  const CIRCLES = [
    { id: "team-group-general", slug: "general", name: "General", emoji: "👋" },
    { id: "team-group-eng", slug: "engineering", name: "Engineering", emoji: "🛠️" },
  ];
  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;
</script>

<Story name="Loading" args={{ zero: "loading" }} />

<Story name="Error" args={{ zero: "error" }} />

<Story name="Empty" />

<Story name="Slack importing" args={{ row: SLACK_IMPORTING }} />

<Story name="Discord, reading history" args={{ row: DISCORD_READING }} />

<Story name="Discord, done" args={{ row: DISCORD_DONE, circles: CIRCLES }} />

<Story name="Discord, bot removed" args={{ row: DISCORD_FAILED }} />

<Story
  name="Discord, reading history at phone width"
  args={{ row: DISCORD_READING }}
  globals={PHONE}
/>
