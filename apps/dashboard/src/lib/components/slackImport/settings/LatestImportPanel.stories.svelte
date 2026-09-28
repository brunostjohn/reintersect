<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImportsStoryProvider from "./ImportsStoryProvider.svelte";
  import { storyLatestRow } from "./importsStoryFixtures";
  import LatestImportPanel from "./LatestImportPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Settings latest import",
    component: LatestImportPanel,
  });

  const IN_SETUP = storyLatestRow({ wizardStep: "people" });
  const IMPORTING = storyLatestRow({
    wizardStep: "export",
    messagesStatus: "running",
    messagesImported: 4210,
    threadsImported: 380,
  });
  const FAILED = storyLatestRow({
    wizardStep: "export",
    status: "failed",
    failedStage: "messages",
    failureCode: "slackRateLimited",
    messagesImported: 1204,
  });
  const CANCELLED = storyLatestRow({ status: "cancelled", wizardStep: "circles" });
  const AWAITING = storyLatestRow({ source: "export", wizardStep: "export" });
  const REMEMBERING_ROW = storyLatestRow({
    wizardStep: "export",
    messagesStatus: "completed",
    filesStatus: "completed",
    memoryStatus: "running",
    memoryUnitsDone: 42,
    memoryUnitsPlanned: 180,
    messagesImported: 5200,
    conversationsPromoted: 88,
  });
  const REMEMBERING = {
    ...REMEMBERING_ROW,
    groups: REMEMBERING_ROW.groups.map((group) => ({ ...group, promotionCompletedAt: 1 })),
  };
  const DONE_WITH_MEMORIES = storyLatestRow({
    status: "completed",
    wizardStep: "done",
    messagesImported: 5200,
    conversationsPromoted: 88,
    memoryStatus: "completed",
    memoriesImported: 214,
  });
  const DONE = storyLatestRow({
    status: "completed",
    wizardStep: "done",
    messagesImported: 5200,
    conversationsPromoted: 88,
    slackTeamIconUrl: null,
  });
</script>

<Story asChild name="No import yet">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={null} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Waiting for the export">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={AWAITING} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Finished without a workspace icon">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={DONE} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Remembering what was said">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={REMEMBERING} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Finished with memories">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={DONE_WITH_MEMORIES} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Setup in progress">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={IN_SETUP} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Importing messages">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={IMPORTING} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Failed">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={FAILED} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>

<Story asChild name="Cancelled">
  <ImportsStoryProvider>
    {#snippet children(actions)}
      <LatestImportPanel row={CANCELLED} {actions} />
    {/snippet}
  </ImportsStoryProvider>
</Story>
