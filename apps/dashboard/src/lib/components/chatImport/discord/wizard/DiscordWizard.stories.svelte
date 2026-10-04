<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DiscordWizardStoryHarness from "$lib/components/chatImport/discord/story/DiscordWizardStoryHarness.svelte";
  import {
    STORY_DISCORD_IMPORT_ID,
    storyDiscordExportPart,
    storyDiscordImportRow,
  } from "$lib/components/chatImport/discord/story/discordConnectStoryFixtures";
  import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Wizard",
    component: DiscordWizardStoryHarness,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: { page: { url: new URL("https://app.reintersect.com/onboarding/discord") } },
      },
    },
  });

  const CONNECTED_ROW = storyDiscordImportRow({
    connectedAt: 1,
    wizardStep: "circles",
    snapshotStatus: "completed",
    proposalStatus: "completed",
    channelCount: 13,
    personCount: 12,
  });

  const BOT_REMOVED_ROW = storyDiscordImportRow({
    ...CONNECTED_ROW,
    wizardStep: "export",
    status: "failed",
    failedStage: "messages",
    failureCode: "botRemoved",
    botLeftAt: 1,
  });

  const SNAPSHOT_FAILED_ROW = storyDiscordImportRow({
    connectedAt: 1,
    wizardStep: "circles",
    status: "failed",
    failedStage: "snapshot",
    failureCode: "providerUnavailable",
    snapshotStatus: "failed",
  });

  const MARKDOWN_ROW = storyDiscordImportRow({
    id: `${STORY_DISCORD_IMPORT_ID}-wizard-markdown`,
    source: "export",
    status: "failed",
    failedStage: "export",
    failureCode: "exportMarkdownRendered",
    exportParts: [
      storyDiscordExportPart("part-1", "failed", {
        importId: `${STORY_DISCORD_IMPORT_ID}-wizard-markdown`,
        failureCode: "exportMarkdownRendered",
      }),
    ],
  });

  const SLACK_ROW = storyImportRow({ wizardStep: "people" });
</script>

<Story name="Loading" args={{ zero: "loading" }} />

<Story name="Couldn't load" args={{ zero: "error" }} />

<Story name="Idle" args={{ row: null }} />

<Story name="Missing Administrator" args={{ row: null, failureParam: "missing_permissions" }} />

<Story name="Denied" args={{ row: null, failureParam: "denied" }} />

<Story name="Connected, continue" args={{ row: CONNECTED_ROW, requested: "connect" }} />

<Story name="Bot removed, reconnect" args={{ row: BOT_REMOVED_ROW }} />

<Story name="Reading failed, try again" args={{ row: SNAPSHOT_FAILED_ROW }} />

<Story name="Archive, rendered markdown" args={{ row: MARKDOWN_ROW }} />

<Story name="Slack import in progress" args={{ row: SLACK_ROW }} />

<Story
  name="Phone width, idle"
  args={{ row: null }}
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
/>

<Story
  name="Phone width, archive upload"
  args={{ row: storyDiscordImportRow({ source: "export" }) }}
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
/>
