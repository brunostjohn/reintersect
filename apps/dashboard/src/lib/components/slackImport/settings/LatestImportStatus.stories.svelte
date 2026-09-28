<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImportsStoryProvider from "./ImportsStoryProvider.svelte";
  import { storyLatestRow } from "./importsStoryFixtures";
  import LatestImportStatus from "./LatestImportStatus.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Settings import status",
    component: LatestImportStatus,
  });

  const ROW = storyLatestRow();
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
          view: { kind: "downloadingFiles", downloaded: 320, total: 960, estimatedEndAt: null },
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
          view: { kind: "failed", stage: "messages", code: "slackRateLimited", messages: 0 },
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
