<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { MAYA, SAM, SOURCE_TITLE, TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();

  const filters = ["Everything", "Conversations", "People", "Circles"];
</script>

<div class="scene" class:expanded>
  <div class="panel">
    <div class="query">
      <Icon id="search" size={24} />
      <span>Why did we cut the checklist?</span>
    </div>
    <div class="filters">
      {#each filters as filter (filter)}
        <span class="tab" class:pressed={filter === "Everything"}>{filter}</span>
      {/each}
    </div>
    <div class="results">
      <div class="result">
        <p class="circle">
          <PersonAvatar person={MAYA} class="size-4 shrink-0" />
          Maya in 💜 Product
        </p>
        <div class="heading">
          <p>{TITLE}</p>
          <span class="badge ft-pulse" style:--replay-delay="400ms">
            <Icon id="check-check" size={10} />Decided
          </span>
        </div>
        <p class="snippet">
          Everything after is
          <span class="match ft-shimmer" style:--replay-delay="200ms">under 15%</span>, people never
          get there.
        </p>
      </div>
      <div class="result">
        <p class="circle">
          <PersonAvatar person={SAM} class="size-4 shrink-0" />
          Sam in 🧑‍💻 Engineering
        </p>
        <div class="heading"><p>{SOURCE_TITLE}</p></div>
        <p class="snippet">
          Connect a source 91%, invite 68%, create a board 44%. After the board,
          <span class="match">under 15%</span>.
        </p>
      </div>
      {#if expanded}
        <div class="result kind">
          <span class="kind-label"
            ><Icon id="circle" size={12} />
            Circles</span
          >
          <Icon id="chevron-right" size={16} />
          <span>💜</span><span>Product</span>
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
  }
  .expanded {
    position: relative;
  }
  .panel {
    position: absolute;
    top: 8px;
    right: -80px;
    left: 12px;
  }
  .query {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 16px;
    border-bottom: 1px solid var(--pd-border);
    color: var(--pd-muted-fg);
    white-space: nowrap;
  }
  .query span {
    color: var(--pd-fg);
    font-size: 18px;
    line-height: 28px;
  }
  .filters {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--pd-border);
  }
  .tab {
    padding: 4px 8px;
    border-radius: 6px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    line-height: 20px;
    white-space: nowrap;
  }
  .pressed {
    background: var(--pd-muted);
    color: var(--pd-fg);
  }
  .results {
    padding: 8px 8px 0;
  }
  .result {
    padding: 6px 8px;
    font-size: 14px;
    line-height: 20px;
  }
  .circle {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-bottom: 4px;
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
    white-space: nowrap;
  }
  .heading {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 2px;
    white-space: nowrap;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: 999px;
    background: var(--pd-muted);
    font-size: 10px;
    font-weight: 500;
    line-height: 16px;
  }
  .badge > :global(svg) {
    color: var(--pd-muted-fg);
  }
  .snippet {
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 1.25;
    white-space: nowrap;
  }
  .match {
    color: var(--pd-fg);
    font-weight: 600;
  }
  .kind {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--pd-fg);
    white-space: nowrap;
  }
  .kind-label {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--pd-muted-fg);
  }
  .kind > :global(svg) {
    color: var(--pd-muted-fg);
  }
  .expanded .panel {
    position: relative;
    inset: auto;
  }
  .expanded .query {
    padding: 0 0 14px;
    white-space: normal;
  }
  .expanded .filters {
    flex-wrap: wrap;
    row-gap: 4px;
    padding: 10px 0;
  }
  .expanded .results {
    padding: 10px 0 0;
  }
  .expanded .result {
    padding: 6px 0;
  }
  .expanded .result + .result {
    padding-top: 12px;
  }
  .expanded .circle,
  .expanded .heading,
  .expanded .kind {
    flex-wrap: wrap;
    row-gap: 4px;
    white-space: normal;
  }
  .expanded .snippet {
    white-space: normal;
  }
  @container (max-width: 340px) {
    .scene:not(.expanded) .panel {
      top: 12px;
      left: 8px;
    }
  }
</style>
