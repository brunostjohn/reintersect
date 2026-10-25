<script module lang="ts">
  import type { Component } from "svelte";
  import type { BentoCardId } from "$lib/copy/home";
  import ConnectFragment from "$lib/components/after/bento/ConnectFragment.svelte";
  import DmFragment from "$lib/components/after/bento/DmFragment.svelte";
  import ImportFragment from "$lib/components/after/bento/ImportFragment.svelte";
  import InstantFragment from "$lib/components/after/bento/InstantFragment.svelte";
  import MemoryFragment from "$lib/components/after/bento/MemoryFragment.svelte";
  import SdkFragment from "$lib/components/after/bento/SdkFragment.svelte";
  import SearchFragment from "$lib/components/after/bento/SearchFragment.svelte";

  const FRAGMENTS: Record<BentoCardId, Component> = {
    slack: ImportFragment,
    connect: ConnectFragment,
    search: SearchFragment,
    agents: MemoryFragment,
    dms: DmFragment,
    instant: InstantFragment,
    build: SdkFragment,
  };
</script>

<script lang="ts">
  import BentoCard from "$lib/components/after/bento/BentoCard.svelte";
  import { BENTO_COPY } from "$lib/copy/home";
  import "./after.css";
  import "./bento.css";
</script>

<section class="after-section bento" aria-labelledby="bento-title">
  <div class="after-inner">
    <h2 id="bento-title" class="after-heading">{BENTO_COPY.heading}</h2>
    <div class="bento-grid">
      {#each BENTO_COPY.cards as card (card.id)}
        {@const Fragment = FRAGMENTS[card.id]}
        <BentoCard title={card.title} body={card.body} surface="bento">
          <Fragment />
        </BentoCard>
      {/each}
    </div>
  </div>
</section>
