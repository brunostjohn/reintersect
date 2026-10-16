<script lang="ts">
  import type { IntegrationReferenceDetails } from "@reintersect/effect/schema/externalReferences";
  import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
  import { untrack } from "svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import ExternalReferenceNode from "#svelte/nodes/externalReference/ExternalReferenceNode.svelte";
  import ReferenceCard from "#svelte/nodes/externalReference/ReferenceCard.svelte";
  import { createReferenceStoryAdapter } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import ReferenceBlock from "#svelte/nodes/referenceBlock/ReferenceBlock.svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setIntegrationAppAdapter } from "./appAdapter";
  import {
    INTEGRATION_STORY_APP,
    integrationAttrsOf,
    integrationRecordOf,
    integrationStoryApps,
    integrationStoryData,
  } from "./integrationStoryFixtures";

  interface Props {
    mode: "loading" | "fetching" | "ready";
    details: IntegrationReferenceDetails;
    title?: string | null;
    app?: BlockUiAttribution | null;
    admin?: boolean;
  }

  const {
    mode,
    details,
    title = null,
    app = INTEGRATION_STORY_APP,
    admin = true,
  }: Props = $props();

  const initial = untrack(() => ({ mode, details, app, admin }));
  const attrs = $derived(integrationAttrsOf(details, title));
  const storyAdapter = createReferenceStoryAdapter(initial.mode, initial.details);

  setRichContentInteractive(() => true);
  if (initial.mode !== "loading") {
    setExternalReferenceAdapter({
      ...storyAdapter,
      settingsHref: () => (initial.admin ? "/settings/workspace/integrations" : undefined),
    });
  }
  setReferenceDataAdapter(
    integrationStoryData({
      scope: `integration-story-${initial.mode}`,
      rows: initial.mode === "ready" ? [integrationRecordOf(initial.details)] : [],
      settled: initial.mode !== "loading",
    }),
  );
  if (initial.app) setIntegrationAppAdapter(integrationStoryApps(initial.app));
</script>

<div class="flex max-w-full flex-col gap-8 bg-background p-4 text-foreground">
  <p class="max-w-[640px] text-sm leading-[1.6]">
    Shipping update:
    <ExternalReferenceNode {...attrs} />
    went out this morning, so the release notes can go live.
  </p>

  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <ReferenceCard {attrs} />
  </div>

  <div class="w-[640px] max-w-full">
    <ReferenceBlock {attrs} />
  </div>

  <div class="max-w-[360px]">
    <ReferenceBlock {attrs} />
  </div>
</div>
