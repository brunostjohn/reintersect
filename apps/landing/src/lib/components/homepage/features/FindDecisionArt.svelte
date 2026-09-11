<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { MAYA, SAM, SOURCE_TITLE, TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();

  const FILTERS = ["Everything", "Conversations", "People", "Circles"];
</script>

<div class={["scene", { expanded }]}>
  <div class="surface">
    <div class="field">
      <Icon id="search" size={24} />
      <span class="query">onboarding checklist</span>
    </div>
    <div class="filters">
      {#each FILTERS as filter, index (filter)}
        <span class="filter" class:active={index === 0}>{filter}</span>
      {/each}
    </div>
    <div class="results">
      <article class="result selected">
        <p class="circle">
          <PersonAvatar person={MAYA} class="size-4 shrink-0" />
          Maya in 💜 Product
        </p>
        <div class="title">
          <p>{TITLE}</p>
          <span class="badge ft-pulse" style:--replay-delay="400ms">
            <Icon id="check-check" size={10} />Decided
          </span>
        </div>
        <p class="snippet">
          Cut the <span class="match ft-shimmer" style:--replay-delay="200ms">checklist</span> to
          three steps
        </p>
      </article>
      <article class="result">
        <p class="circle">
          <PersonAvatar person={SAM} class="size-4 shrink-0" />
          Sam in 🧑‍💻 Engineering
        </p>
        <div class="title">
          <p>{SOURCE_TITLE}</p>
          <span class="badge"><Icon id="check-check" size={10} />Decided</span>
        </div>
        <p class="snippet">
          Everything after the board is
          <span class="match ft-shimmer" style:--replay-delay="300ms">under 15%</span>
        </p>
      </article>
    </div>
  </div>
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--pd-bg);
  }
  .expanded {
    position: relative;
  }
  .surface {
    position: absolute;
    top: 0;
    right: -110px;
    left: 0;
  }
  .field {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 16px;
    border-bottom: 1px solid var(--pd-border);
    color: var(--pd-muted-fg);
  }
  .query {
    color: var(--pd-fg);
    font-size: 18px;
    line-height: 28px;
    white-space: nowrap;
  }
  .filters {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--pd-border);
  }
  .filter {
    flex-shrink: 0;
    padding: 4px 8px;
    border-radius: 6px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    line-height: 20px;
  }
  .active {
    background: var(--pd-muted);
    color: var(--pd-fg);
  }
  .results {
    padding: 8px 8px 0;
  }
  .result {
    padding: 6px 8px;
    border-radius: 4px;
  }
  .selected {
    background: var(--pd-muted);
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
  .title {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 2px;
    font-size: 14px;
    line-height: 20px;
    white-space: nowrap;
  }
  .badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 4px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: 999px;
    background: var(--pd-muted);
    color: var(--pd-fg);
    font-size: 10px;
    font-weight: 500;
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
  .expanded .surface {
    position: relative;
    inset: auto;
  }
  .expanded .query {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .expanded .filters {
    flex-wrap: wrap;
    row-gap: 4px;
  }
  .expanded .title p {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .expanded .snippet {
    white-space: normal;
  }
  @container (max-width: 420px) {
    .expanded .field,
    .expanded .filters,
    .expanded .results {
      padding-inline: 0;
    }
  }
</style>
