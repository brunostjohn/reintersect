<script lang="ts">
  import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
  import type { ReintersectFixtureData } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import ReferenceBlockStoryHarness from "#svelte/nodes/referenceBlock/ReferenceBlockStoryHarness.svelte";

  interface GalleryCase {
    readonly details: ReintersectReferenceDetails;
    readonly reintersect: ReintersectFixtureData;
  }

  interface Props {
    cases: ReadonlyArray<GalleryCase>;
  }

  const { cases }: Props = $props();
</script>

<div class="flex flex-col">
  {#each cases as { details, reintersect } (details.url)}
    <div data-reintersect-gallery-kind={details.kind}>
      <ReferenceBlockStoryHarness mode="ready" {details} {reintersect} />
    </div>
  {/each}
</div>
