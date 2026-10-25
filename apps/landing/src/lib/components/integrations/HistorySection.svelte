<script module lang="ts">
  import type { Component } from "svelte";
  import type { HistoryFeatureId } from "$lib/copy/integrations";
  import ConnectFragment from "$lib/components/after/bento/ConnectFragment.svelte";
  import ImportFragment from "$lib/components/after/bento/ImportFragment.svelte";

  const FRAGMENTS: Record<HistoryFeatureId, Component> = {
    import: ImportFragment,
    connect: ConnectFragment,
  };
</script>

<script lang="ts">
  import BentoCard from "$lib/components/after/bento/BentoCard.svelte";
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
  import "$lib/components/after/bento.css";
</script>

<section id="coming-from-slack" class="integrations-section" aria-labelledby="integrations-history">
  <div class="integrations-section-lead">
    <h2 id="integrations-history">{INTEGRATIONS_COPY.historyHeading}</h2>
    <p>{INTEGRATIONS_COPY.historyLine}</p>
  </div>
  <div class="integrations-moments" data-layout="history">
    {#each INTEGRATIONS_COPY.history as feature (feature.id)}
      {@const Fragment = FRAGMENTS[feature.id]}
      <BentoCard title={feature.name} body={feature.body} surface="integrations">
        <Fragment />
      </BentoCard>
    {/each}
  </div>
</section>
