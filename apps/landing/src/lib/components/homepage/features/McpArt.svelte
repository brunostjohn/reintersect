<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { MAYA, TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  {#if expanded}
    <pre
      class="snippet ft-mono"
    >claude mcp add --transport http reintersect https://api.reintersect.com/mcp</pre>
  {/if}

  <div class="chain">
    <div class="summary"><span>Worked for 3s</span><Icon id="chevron-down" size={16} /></div>
    <div class="step has-next">
      <span class="icon"><Icon id="search" size={16} /></span>
      <span class="line">
        <code class="call ft-mono ft-shimmer">SearchReintersect("onboarding checklist")</code>
      </span>
    </div>
    <div class="step">
      <span class="icon"><Icon id="book-open" size={16} /></span>
      <span class="line">Read 1 conversation and its Decision.</span>
    </div>
  </div>

  <div class="result">
    <div class="circle">
      <PersonAvatar person={MAYA} class="size-4 shrink-0" />
      <p>Maya in 💜 Product</p>
    </div>
    <div class="title">
      <p class="ft-shimmer" style:--replay-delay="320ms">{TITLE}</p>
      <span class="badge"><Icon id="check-check" size={10} />Decided</span>
    </div>
    <div class="match">
      <p>Keep <span>connect, invite, and board</span>. The other four move to settings.</p>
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
    gap: 16px;
  }
  .snippet {
    position: absolute;
    top: 14px;
    right: 28px;
    left: 28px;
    overflow: hidden;
    padding: 12px 16px;
    border: 1px solid rgb(159 159 169 / 0.15);
    border-radius: 8px;
    background: var(--pd-muted);
    color: var(--pd-fg);
    font-size: 13px;
    line-height: 1.625;
  }
  .chain {
    position: absolute;
    top: 24px;
    right: -300px;
    left: 20px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    line-height: 20px;
  }
  .summary {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 12px;
    font-variant-numeric: tabular-nums;
  }
  .summary > :global(svg) {
    transform: rotate(180deg);
  }
  .step {
    position: relative;
    display: grid;
    grid-template-columns: 1rem minmax(0, 1fr);
    align-items: start;
    column-gap: 12px;
  }
  .has-next {
    padding-bottom: 12px;
  }
  .has-next::after {
    content: "";
    position: absolute;
    top: 20px;
    bottom: 0;
    left: 8px;
    width: 1px;
    transform: translateX(-50%);
    background: rgb(159 159 169 / 0.3);
  }
  .icon {
    display: inline-flex;
    width: 16px;
    height: 20px;
    align-items: center;
    justify-content: center;
  }
  .line {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .call {
    color: rgb(250 250 250 / 0.9);
    font-size: 13px;
  }
  .result {
    position: absolute;
    top: 112px;
    left: 48px;
    width: 470px;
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
  .match p {
    display: inline-block;
    max-width: 100%;
    overflow: hidden;
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 1.25;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .match span {
    color: var(--pd-fg);
    font-weight: 600;
  }
  .expanded .snippet {
    position: relative;
    inset: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .expanded .chain {
    position: relative;
    inset: auto;
  }
  .expanded .line {
    overflow: visible;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .expanded .result {
    position: relative;
    inset: auto;
    width: auto;
  }
  .expanded .title {
    white-space: normal;
  }
  .expanded .match p {
    overflow: visible;
    white-space: normal;
  }
  @container (min-width: 300px) {
    .scene:not(.expanded) .chain {
      top: 34px;
    }
    .scene:not(.expanded) .result {
      top: 122px;
    }
  }
</style>
