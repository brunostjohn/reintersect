<script lang="ts">
  import type { RecapSummaryFixture } from "./recapSummaryFixtures";
  import type { RecapSummaryView } from "./types";
  import GuestRecapView from "./GuestRecapView.svelte";
  import { guestRecapFixture } from "./recapFixtures";
  import { RECAP_SUMMARY_FIXTURES } from "./recapSummaryFixtures";

  interface Props {
    long?: boolean;
    fixture?: RecapSummaryFixture;
    untitled?: boolean;
    view?: RecapSummaryView;
    onViewChange?: (view: RecapSummaryView) => void;
  }

  const { long = false, fixture, untitled = false, view, onViewChange }: Props = $props();

  const recap = $derived(
    guestRecapFixture({
      long,
      summary: fixture === undefined ? undefined : RECAP_SUMMARY_FIXTURES[fixture],
      ...(untitled ? { title: null } : {}),
    }),
  );
</script>

<div class="fixed inset-0">
  <GuestRecapView {recap} {view} {onViewChange} />
</div>
