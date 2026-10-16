<script lang="ts">
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import ExternalReferenceNode from "#svelte/nodes/externalReference/ExternalReferenceNode.svelte";
  import { createReferenceStoryAdapter } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setIntegrationAppAdapter } from "./appAdapter";
  import {
    INTEGRATION_STORY_APP,
    INTEGRATION_STORY_DEPLOYMENT,
    INTEGRATION_STORY_RUNBOOK,
    integrationAttrsOf,
    integrationRecordOf,
    integrationStoryApps,
    integrationStoryData,
    integrationStoryFailed,
    integrationStoryRunning,
    integrationStoryWithheld,
  } from "./integrationStoryFixtures";

  const running = integrationStoryRunning("dpl_building");
  const failed = integrationStoryFailed("dpl_failed");
  const forbidden = integrationStoryWithheld("forbidden");
  const notFound = integrationStoryWithheld("notFound");
  const resolved = [INTEGRATION_STORY_DEPLOYMENT, INTEGRATION_STORY_RUNBOOK, running, failed];

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(createReferenceStoryAdapter("ready", INTEGRATION_STORY_DEPLOYMENT));
  setReferenceDataAdapter(
    integrationStoryData({
      scope: "integration-story-chips",
      rows: [...resolved, forbidden, notFound].map(integrationRecordOf),
      settled: true,
    }),
  );
  setIntegrationAppAdapter(integrationStoryApps(INTEGRATION_STORY_APP));
</script>

<div class="flex max-w-full flex-col gap-4 bg-background p-4 text-foreground">
  <p class="max-w-[640px] text-sm leading-[1.6]">
    The release is close.
    <ExternalReferenceNode {...integrationAttrsOf(INTEGRATION_STORY_DEPLOYMENT)} />
    is live, <ExternalReferenceNode {...integrationAttrsOf(running)} /> is still building, and
    <ExternalReferenceNode {...integrationAttrsOf(failed)} />
    rolled back, so follow
    <ExternalReferenceNode {...integrationAttrsOf(INTEGRATION_STORY_RUNBOOK)} />
    before the next try.
  </p>
  <p class="max-w-[640px] text-sm leading-[1.6]">
    The audit links are harder to reach:
    <ExternalReferenceNode {...integrationAttrsOf(forbidden, "Q3 access review")} />
    is restricted and
    <ExternalReferenceNode {...integrationAttrsOf(notFound)} />
    is gone.
  </p>
</div>
