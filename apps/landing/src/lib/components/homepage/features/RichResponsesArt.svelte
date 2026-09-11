<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";

  const { expanded }: FeatureArtProps = $props();

  const bars = [
    { label: "Connect", value: "91%", height: "158px" },
    { label: "Invite", value: "68%", height: "118px" },
    { label: "Board", value: "44%", height: "76px" },
  ];
</script>

<div class="scene" class:expanded>
  {#if expanded}
    <div class="stats">
      <div class="tile">
        <div class="head"><p>Connect a source</p></div>
        <p class="figure ft-shimmer">91%</p>
      </div>
      <div class="tile">
        <div class="head"><p>Invite a teammate</p></div>
        <p class="figure ft-shimmer" style:--replay-delay="120ms">68%</p>
      </div>
    </div>
    <p class="caption">Checklist steps</p>
  {/if}
  <figure class="chart">
    <div class="plot">
      {#each bars as bar, index (bar.label)}
        <span class="band">
          <span class="value ft-shimmer">{bar.value}</span>
          <i
            class="ft-pulse"
            style:--replay-delay="200ms"
            style:--i={index}
            style:--h={bar.height}
          ></i>
        </span>
      {/each}
    </div>
    <div class="axis">
      {#each bars as bar (bar.label)}
        <span>{bar.label}</span>
      {/each}
    </div>
    <div class="tip ft-pulse" style:--replay-delay="480ms">
      <span class="swatch"></span>
      <span class="tip-label">Checklist steps</span>
      <span class="tip-value">68%</span>
    </div>
  </figure>
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
  }
  .expanded {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 240px) minmax(0, 1fr);
    grid-template-areas:
      "stats caption"
      "stats chart";
    align-content: start;
    gap: 12px 20px;
  }
  .stats {
    position: absolute;
    top: 60px;
    left: 28px;
    display: grid;
    width: 260px;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .tile {
    display: flex;
    height: 80px;
    flex-direction: column;
    padding: 12px;
    border: 1px solid rgb(250 250 250 / 0.15);
    border-radius: 8px;
    background: var(--pd-bg);
  }
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    color: var(--pd-muted-fg);
    font-size: 12px;
    font-weight: 500;
    line-height: 16px;
  }
  .figure {
    margin-top: auto;
    padding-top: 8px;
    font-size: 24px;
    font-weight: 600;
    line-height: 32px;
    letter-spacing: -0.025em;
    font-variant-numeric: tabular-nums;
  }
  .caption {
    position: absolute;
    top: 28px;
    left: 320px;
    font-size: 14px;
    font-weight: 500;
    line-height: 20px;
  }
  .chart {
    position: absolute;
    top: 2px;
    left: 16px;
    width: 340px;
    height: 224px;
    margin: 0;
    font-size: 12px;
  }
  .plot {
    display: grid;
    height: 190px;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .band {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
  }
  .band i {
    width: 60%;
    height: var(--h);
    border-radius: 6px 6px 0 0;
    background: oklch(0.985 0 0);
  }
  .value {
    line-height: 16px;
    font-variant-numeric: tabular-nums;
  }
  .axis {
    display: grid;
    height: 34px;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding-top: 8px;
    color: var(--pd-muted-fg);
    text-align: center;
  }
  .tip {
    position: absolute;
    top: 42px;
    left: 100px;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 144px;
    padding: 6px 10px;
    border: 1px solid rgb(39 39 42 / 0.5);
    border-radius: 8px;
    background: var(--pd-bg);
    box-shadow: 0 20px 25px -5px rgb(0 0 0 / 0.45);
  }
  .swatch {
    width: 10px;
    height: 10px;
    flex-shrink: 0;
    border-radius: 2px;
    background: oklch(0.985 0 0);
  }
  .tip-label {
    color: var(--pd-muted-fg);
  }
  .tip-value {
    margin-left: auto;
    font-family: var(--pd-mono);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .expanded .stats {
    position: relative;
    inset: auto;
    width: auto;
    grid-area: stats;
    align-content: stretch;
  }
  .expanded .tile {
    height: auto;
    min-height: 80px;
  }
  .expanded .caption {
    position: relative;
    inset: auto;
    grid-area: caption;
  }
  .expanded .chart {
    position: relative;
    inset: auto;
    width: auto;
    height: auto;
    grid-area: chart;
  }
  .expanded .tip {
    top: 40px;
    right: 0;
    left: 0;
    width: fit-content;
    max-width: 100%;
    margin: 0 auto;
  }
  @container (min-width: 320px) {
    .scene:not(.expanded) .chart {
      top: 16px;
    }
  }
  @container (max-width: 520px) {
    .expanded {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        "stats"
        "caption"
        "chart";
    }
  }
</style>
