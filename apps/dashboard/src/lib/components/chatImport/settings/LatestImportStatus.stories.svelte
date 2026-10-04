<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImportsStoryProvider from "./ImportsStoryProvider.svelte";
  import { storyDiscordRow, storyLatestRow } from "./importsStoryFixtures";
  import LatestImportStatus from "./LatestImportStatus.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Settings import status",
    component: LatestImportStatus,
  });

  const ROW = storyLatestRow();
  const DISCORD_ROW = storyDiscordRow({ source: "export", wizardStep: "export" });
  const DISCORD_BOT_ROW = storyDiscordRow({ wizardStep: "export" });
  const noop = () => undefined;
</script>

<Story asChild name="Setup">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportStatus
        row={ROW}
        view={{ kind: "setup", step: "announce" }}
        {actions}
        onStartOver={noop}
      />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Downloading files">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportStatus
        row={ROW}
        view={{
          kind: "stage",
          view: {
            kind: "downloadingFiles",
            provider: "slack",
            downloaded: 320,
            total: 960,
            estimatedEndAt: null,
          },
        }}
        {actions}
        onStartOver={noop}
      />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Failed">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportStatus
        row={ROW}
        view={{
          kind: "stage",
          view: {
            kind: "failed",
            provider: "slack",
            stage: "messages",
            code: "rateLimited",
            messages: 0,
          },
        }}
        {actions}
        onStartOver={noop}
      />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Cancelled">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportStatus row={ROW} view={{ kind: "cancelled" }} {actions} onStartOver={noop} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Waiting for a Discord export">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportStatus
        row={DISCORD_ROW}
        view={{ kind: "stage", view: { kind: "awaitingExport", provider: "discord" } }}
        {actions}
        onStartOver={noop}
      />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Discord, bot removed">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportStatus
        row={DISCORD_BOT_ROW}
        view={{
          kind: "stage",
          view: {
            kind: "failed",
            provider: "discord",
            stage: "messages",
            code: "botRemoved",
            messages: 6420,
          },
        }}
        {actions}
        onStartOver={noop}
        onAddBot={noop}
        onUploadExport={noop}
      />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Discord, export with formatting">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportStatus
        row={DISCORD_ROW}
        view={{
          kind: "stage",
          view: {
            kind: "failed",
            provider: "discord",
            stage: "export",
            code: "exportMarkdownRendered",
            messages: 0,
          },
        }}
        {actions}
        onStartOver={noop}
        onAddBot={noop}
        onUploadExport={noop}
      />
    {/snippet}
  </ImportsStoryProvider>
</Story>
