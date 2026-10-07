<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CirclesPanelStoryHarness from "./CirclesPanelStoryHarness.svelte";
  import { largeWorkspace, STORY_LARGE_WORKSPACE } from "./circlesLargeFixture";
  import { STORY_CHANNELS, STORY_FOLDED_CHANNELS, STORY_GROUPS } from "./circlesStoryFixtures";
  import {
    DISCORD_EXPORT_SOURCE,
    DISCORD_STORY_CHANNELS,
    DISCORD_STORY_GROUPS,
    DISCORD_THREADS_SOURCE,
  } from "./discordCirclesFixtures";

  const DISCORD = {
    provider: "discord",
    groups: DISCORD_STORY_GROUPS,
    channels: DISCORD_STORY_CHANNELS,
  } as const;

  const PERF_WORKSPACE = largeWorkspace({ seed: 5000, channels: 5000, circles: 199, people: 1500 });

  const GENERAL_ID = STORY_GROUPS[0]?.id ?? null;

  const LEGAL_IN_GENERAL = STORY_CHANNELS.map((channel) =>
    channel.name === "legal" ? { ...channel, groupId: GENERAL_ID } : channel,
  );

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Circles panel",
    component: CirclesPanelStoryHarness,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: {
          page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
        },
      },
    },
  });
</script>

<Story name="Proposing" args={{ state: "working" }} />

<Story name="Proposal failed" args={{ state: "failed" }} />

<Story name="Reconnect needed" args={{ state: "reconnect" }} />

<Story name="Empty" args={{ state: "empty" }} />

<Story name="Reviewing" args={{ state: "populated", channels: STORY_FOLDED_CHANNELS }} />

<Story
  name="Reviewing large"
  args={{
    state: "populated",
    groups: STORY_LARGE_WORKSPACE.groups,
    channels: STORY_LARGE_WORKSPACE.channels,
  }}
/>

<Story
  name="Reviewing large at phone width"
  args={{
    state: "populated",
    groups: STORY_LARGE_WORKSPACE.groups,
    channels: STORY_LARGE_WORKSPACE.channels,
  }}
  globals={{ viewport: { value: "mobile2", isRotated: false } }}
/>

<Story
  name="Reviewing 5,000 channels"
  args={{ state: "populated", groups: PERF_WORKSPACE.groups, channels: PERF_WORKSPACE.channels }}
/>

<Story name="Creating circles" args={{ state: "reviewing", circlesStatus: "running" }} />

<Story name="Creating circles failed" args={{ state: "reviewing", circlesStatus: "failed" }} />

<Story
  name="Created"
  args={{
    state: "reviewing",
    groups: STORY_LARGE_WORKSPACE.groups,
    channels: STORY_LARGE_WORKSPACE.channels,
  }}
/>

<Story name="Discord, proposing" args={{ ...DISCORD, state: "working" }} />

<Story name="Discord, empty" args={{ ...DISCORD, state: "empty" }} />

<Story name="Discord, reviewing" args={{ ...DISCORD, state: "populated" }} />

<Story
  name="Discord, reviewing at phone width"
  args={{ ...DISCORD, state: "populated" }}
  globals={{ viewport: { value: "mobile2", isRotated: false } }}
/>

<Story
  name="Discord, creating circles failed"
  args={{ ...DISCORD, state: "reviewing", circlesStatus: "failed" }}
/>

<Story name="Discord, created" args={{ ...DISCORD, state: "reviewing" }} />

<Story
  name="Private channel in General"
  args={{ state: "populated", channels: LEGAL_IN_GENERAL }}
/>

<Story
  name="Discord export, reviewing"
  args={{ ...DISCORD, method: "export", channels: DISCORD_EXPORT_SOURCE.channels, state: "populated" }}
/>

<Story
  name="Discord with private threads, reviewing"
  args={{ ...DISCORD, channels: DISCORD_THREADS_SOURCE.channels, state: "populated" }}
/>

<Story
  name="Discord with private threads, created"
  args={{ ...DISCORD, channels: DISCORD_THREADS_SOURCE.channels, state: "reviewing" }}
/>
