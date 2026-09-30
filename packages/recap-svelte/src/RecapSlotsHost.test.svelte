<script lang="ts">
  import type { CallDebriefTarget } from "@reintersect/calls";
  import type { RecapCiteContext } from "./types";
  import { callDebriefRef } from "@reintersect/calls";
  import RecapCites from "./RecapCites.svelte";
  import RecapDocument from "./RecapDocument.svelte";
  import { recapCallFixture, recapTranscriptFixture } from "./recapFixtures";
  import { segmentTimes } from "./recapModel";

  interface Props {
    onCite: (seq: number) => void;
  }

  const { onCite }: Props = $props();

  const call = recapCallFixture();
  const citeTimes = segmentTimes(recapTranscriptFixture);
</script>

{#snippet lede(cite: RecapCiteContext)}
  <p data-testid="lede">From memory<RecapCites cites={[4]} {...cite} /></p>
{/snippet}

{#snippet annotation(target: CallDebriefTarget, cite: RecapCiteContext)}
  {#if callDebriefRef(target) === "n1"}
    <p data-testid="annotation">Promised on the last call<RecapCites cites={[6]} {...cite} /></p>
  {/if}
{/snippet}

{#snippet pane()}
  <div></div>
{/snippet}

<RecapDocument
  {call}
  {citeTimes}
  pageScroller={null}
  {onCite}
  {lede}
  {annotation}
  transcriptPane={pane}
  chatPane={pane}
/>
