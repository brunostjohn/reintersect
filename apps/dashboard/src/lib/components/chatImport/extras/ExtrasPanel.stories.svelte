<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    storyDiscordArchiveRow,
    storyDiscordImportRow,
  } from "$lib/components/chatImport/home/discordImportFixtures";
  import SlackPanelStoryProvider from "$lib/components/chatImport/story/SlackPanelStoryProvider.svelte";
  import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";
  import ExtrasPanel from "./ExtrasPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Extras panel",
    component: ExtrasPanel,
  });

  const ROW = storyImportRow({ wizardStep: "extras" });
  const EMOJI_UNCOUNTED_ROW = storyImportRow({ wizardStep: "extras", customEmojiCount: 0 });
  const EMOJI_OFF_ROW = storyImportRow({ wizardStep: "extras", includeEmoji: false });
  const INTEGRATIONS_ROW = storyImportRow({
    wizardStep: "extras",
    detectedIntegrations: [
      { slug: "github", name: "GitHub", source: "bot" },
      { slug: "linear", name: "Linear", source: "log" },
      { slug: "notion", name: "Notion", source: "log" },
    ],
  });
  const EXPORT_COUNTS_ROW = storyImportRow({
    wizardStep: "extras",
    source: "export",
    connectedAt: null,
    customEmojiCount: 0,
    huddleTranscriptCount: 12,
    groupDmCount: 4,
    detectedIntegrations: [{ slug: "figma", name: "Figma", source: "bot" }],
  });
  const EXPORT_ROW = storyImportRow({
    wizardStep: "extras",
    source: "export",
    connectedAt: null,
    customEmojiCount: 0,
  });

  const MEMORY_OFF_ROW = storyImportRow({ wizardStep: "extras", includeMemory: false });

  const REVIEW_ROW = storyImportRow({
    wizardStep: "export",
    optionsConfirmedAt: Date.UTC(2026, 8, 24),
    includeEmoji: false,
    windowDays: 30,
  });

  const DISCORD_ROW = storyDiscordImportRow({ wizardStep: "extras" });
  const DISCORD_APPS_ROW = storyDiscordImportRow({
    wizardStep: "extras",
    detectedIntegrations: [
      { slug: "github", name: "GitHub", source: "bot" },
      { slug: "linear", name: "Linear", source: "bot" },
    ],
  });
  const DISCORD_ARCHIVE_ROW = storyDiscordArchiveRow({ wizardStep: "extras" });
  const DISCORD_REVIEW_ROW = storyDiscordImportRow({
    wizardStep: "export",
    optionsConfirmedAt: Date.UTC(2026, 8, 24),
    windowDays: 30,
  });

  const noop = () => undefined;
</script>

<Story asChild name="Loading">
  <SlackPanelStoryProvider zero="loading">
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Error">
  <SlackPanelStoryProvider zero="error">
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="From an export">
  <SlackPanelStoryProvider row={EXPORT_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Populated">
  <SlackPanelStoryProvider row={ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Apps detected">
  <SlackPanelStoryProvider row={INTEGRATIONS_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Export with huddles and group DMs">
  <SlackPanelStoryProvider row={EXPORT_COUNTS_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Emoji not counted yet">
  <SlackPanelStoryProvider row={EMOJI_UNCOUNTED_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Emoji turned off">
  <SlackPanelStoryProvider row={EMOJI_OFF_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Free plan">
  <SlackPanelStoryProvider row={ROW} paid={false}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Memory turned off">
  <SlackPanelStoryProvider row={MEMORY_OFF_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Reviewing">
  <SlackPanelStoryProvider row={REVIEW_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Discord">
  <SlackPanelStoryProvider row={DISCORD_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Discord, apps detected">
  <SlackPanelStoryProvider row={DISCORD_APPS_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Discord, from an export">
  <SlackPanelStoryProvider row={DISCORD_ARCHIVE_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Discord, free plan">
  <SlackPanelStoryProvider row={DISCORD_ROW} paid={false}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Discord, reviewing">
  <SlackPanelStoryProvider row={DISCORD_REVIEW_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story
  asChild
  name="Discord at phone width"
  globals={{ viewport: { value: "mobile2", isRotated: false } }}
>
  <SlackPanelStoryProvider row={DISCORD_ROW}>
    {#snippet children(importState, actions)}
      <ExtrasPanel {importState} {actions} reviewing={false} onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>
