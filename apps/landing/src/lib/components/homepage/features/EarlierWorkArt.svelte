<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { SOURCE_TITLE } from "$lib/components/homepage/product/fixtures";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  <h3 class="title">Onboarding checklist<span class="caret ft-blink"></span></h3>
  {#if expanded}
    <p class="body">Seven steps is a lot before you’ve seen a board.</p>
  {/if}
  <div class="related">
    <span class="trigger">1 similar conversation<Icon id="chevron-down" size={14} /></span>
    <div class="rows">
      <span class="row">
        <span class="circle"><span>🧑‍💻</span><span>Engineering</span></span>
        <span class="row-title ft-shimmer" style:--replay-delay="300ms">{SOURCE_TITLE}</span>
      </span>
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
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .title {
    position: absolute;
    top: 10px;
    left: 28px;
    font-size: 20px;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
  }
  .caret {
    display: inline-block;
    width: 2px;
    height: 1em;
    margin-left: 2px;
    background: currentColor;
    vertical-align: -0.1em;
  }
  .body {
    position: absolute;
    top: 60px;
    right: 28px;
    left: 28px;
    font-size: 16px;
    line-height: 1.65;
  }
  .related {
    position: absolute;
    top: 50px;
    right: -220px;
    left: 20px;
  }
  .trigger {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 0 6px 8px;
    color: var(--pd-muted-fg);
    font-size: 12px;
    font-weight: 500;
    line-height: 16px;
  }
  .trigger > :global(svg) {
    flex-shrink: 0;
    transform: rotate(180deg);
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .row {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 8px;
    padding: 10px 8px;
    border-radius: 8px;
    background: rgb(39 39 42 / 0.5);
  }
  .circle {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 4px;
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
  }
  .row-title {
    min-width: 0;
    overflow: hidden;
    font-size: 14px;
    line-height: 20px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .expanded .title {
    position: relative;
    inset: auto;
    white-space: normal;
  }
  .expanded .body {
    position: relative;
    inset: auto;
  }
  .expanded .related {
    position: relative;
    inset: auto;
  }
</style>
