<script lang="ts">
  import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
  import type { ReintersectFixtureData } from "./connectorRecordFixtures";
  import { referenceFixtureData } from "./connectorRecordFixtures";
  import { setReferenceDataAdapter } from "./dataAdapter";
  import ReintersectCard from "./ReintersectCard.svelte";

  interface Props {
    reintersect: ReintersectReferenceDetails;
    data?: ReintersectFixtureData;
    complete?: boolean;
  }

  const { reintersect, data, complete = true }: Props = $props();

  setReferenceDataAdapter(
    referenceFixtureData(() => ({ orgId: "story-org", reintersect: data, complete })),
  );
</script>

<div class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg">
  <ReintersectCard {reintersect} />
</div>
