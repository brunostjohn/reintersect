<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ExportPanel from "./ExportPanel.svelte";
  import ImportsStoryProvider from "./ImportsStoryProvider.svelte";
  import { STORY_STARTED_AT } from "./importsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Settings export",
    component: ExportPanel,
  });

  const part = (id: string, deletedAt: number | null, failed = false) => ({
    id,
    fileName: `Acme Slack export ${id}.zip`,
    sizeBytes: 612_000_000,
    uploadedAt: STORY_STARTED_AT,
    deletedAt,
    failed,
  });
</script>

<Story asChild name="Nothing uploaded">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <ExportPanel summary={{ kind: "none" }} provider="slack" keptImport={null} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Stored while importing">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <ExportPanel
        summary={{
          kind: "uploaded",
          provider: "slack",
          parts: [part("1", null), part("2", null, true)],
          storedFiles: 2,
          storedBytes: 1_224_000_000,
          importIds: ["import-story"],
          storedImportIds: ["import-story"],
          stillReading: true,
        }}
        provider="slack"
        keptImport={{ id: "import-story", keepExport: true }}
        {actions}
      />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Deleted">
  <ImportsStoryProvider width="phone">
    {#snippet children(actions)}
      <ExportPanel
        summary={{
          kind: "uploaded",
          provider: "slack",
          parts: [part("1", STORY_STARTED_AT)],
          storedFiles: 0,
          storedBytes: 0,
          importIds: ["import-story"],
          storedImportIds: [],
          stillReading: false,
        }}
        provider="slack"
        keptImport={null}
        {actions}
      />
    {/snippet}
  </ImportsStoryProvider>
</Story>
