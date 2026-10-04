<script lang="ts">
  import type { ResourceCitationStoryState } from "./resourceCitationFixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { provideDecisionContext } from "./decisionContext.ts";
  import InteractiveProvenance from "./InteractiveProvenance.svelte";
  import ResourceCitationSource from "./ResourceCitationSource.svelte";
  import {
    RESOURCE_CITATION_DATA,
    resourceCitationRecord,
    resourceCitationReferenceData,
    resourceCitationSource,
  } from "./resourceCitationFixtures";

  interface Props {
    state: ResourceCitationStoryState;
  }

  const { state }: Props = $props();

  provideDecisionContext(() => ({
    post: { title: null },
    decision: { updatedAt: Date.parse("2026-09-21T09:00:00.000Z") },
  }));
  setIsPhoneContext();
  setRichContentInteractive(() => true);
  setReferenceDataAdapter(
    resourceCitationReferenceData(() => ({
      row: resourceCitationRecord(state),
      complete: state !== "loading",
      error: state === "error",
    })),
  );

  const source = $derived(resourceCitationSource(state));
</script>

<div class="flex max-w-full flex-col gap-8 p-4 text-foreground">
  <p class="max-w-prose text-[14.5px] leading-relaxed">
    {#if state === "call" || state === "call-unknown-speaker"}
      The call settled the rollout plan after the retry deadline had expired.
      <InteractiveProvenance data={RESOURCE_CITATION_DATA} sources={[source]}>
        We can ship the first pass by Tuesday
      </InteractiveProvenance>
      and verify the fallback with support.
    {:else if state === "web"}
      <InteractiveProvenance data={RESOURCE_CITATION_DATA} sources={[source]}>
        Pasted links appear as cards with a title and an image.
      </InteractiveProvenance>
    {:else}
      Paging through Granola notes will retry with a fresh cursor because
      <InteractiveProvenance data={RESOURCE_CITATION_DATA} sources={[source]}>
        the cursor expires after ninety seconds, so the second page always fails
      </InteractiveProvenance>
      on the current sync path.
    {/if}
  </p>

  <div
    class="w-[min(calc(100vw-2rem),470px)] max-w-full rounded-xl border border-card-foreground/15 bg-primary-foreground px-1.5 py-2 shadow-lg"
  >
    <ResourceCitationSource data={RESOURCE_CITATION_DATA} {source} onNavigate={() => undefined} />
  </div>
</div>
