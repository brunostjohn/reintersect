<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackPanelStoryProvider from "$lib/components/slackImport/story/SlackPanelStoryProvider.svelte";
  import { storyImportRow } from "$lib/components/slackImport/story/slackStoryFixtures";
  import CirclesCreationFailed from "./CirclesCreationFailed.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Circles creation failed",
    component: CirclesCreationFailed,
  });

  const FAILED_ROW = storyImportRow({
    wizardStep: "partners",
    status: "failed",
    failedStage: "circles",
    failureCode: "internal",
    circlesStatus: "failed",
  });

  const RATE_LIMITED_ROW = storyImportRow({
    wizardStep: "partners",
    status: "failed",
    failedStage: "circles",
    failureCode: "slackRateLimited",
    circlesStatus: "failed",
  });

  const noop = () => undefined;
</script>

<Story asChild name="Failed">
  <SlackPanelStoryProvider row={FAILED_ROW}>
    {#snippet children(_importState, actions)}
      <CirclesCreationFailed row={FAILED_ROW} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Failed with a known cause">
  <SlackPanelStoryProvider row={RATE_LIMITED_ROW}>
    {#snippet children(_importState, actions)}
      <CirclesCreationFailed row={RATE_LIMITED_ROW} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Phone width" globals={{ viewport: { value: "mobile1", isRotated: false } }}>
  <SlackPanelStoryProvider row={FAILED_ROW}>
    {#snippet children(_importState, actions)}
      <CirclesCreationFailed row={FAILED_ROW} {actions} onBack={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>
