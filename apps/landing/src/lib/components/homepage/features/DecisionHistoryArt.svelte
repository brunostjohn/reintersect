<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import {
    DECISION_SUMMARY,
    DECISION_TITLE,
    MAYA,
  } from "$lib/components/homepage/product/fixtures";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class={["scene", { expanded }]}>
  <div class="run">
    <div class="run-head">
      <span class="slot">
        <span class="dot"><span class="ft-ping" style:--replay-delay="200ms"></span></span>
      </span>
      <span class="name ft-shimmer">Updating</span>
      <span class="step">composing the decision</span>
      <Icon id="chevron-down" size={14} />
    </div>
    <p class="started">Started by <span>{MAYA.name}</span> <time>just now</time>.</p>
  </div>

  <section class="ft-fragment card">
    <div class="heading">
      <Icon id="gavel" size={14} />
      <p>Decision</p>
    </div>
    <h2>{DECISION_TITLE}</h2>
    <p class="summary">{DECISION_SUMMARY}</p>
  </section>
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
  }
  .expanded {
    position: relative;
  }
  .run {
    position: absolute;
    z-index: 2;
    top: 10px;
    right: -400px;
    left: 20px;
    padding: 12px 14px;
    border: 1px solid rgb(144 104 247 / 0.25);
    border-radius: 12px 12px 0 0;
    background: var(--pd-bg);
    color: var(--pd-muted-fg);
    box-shadow:
      0 0 0 1px rgb(144 104 247 / 0.28),
      0 0 18px -6px rgb(119 58 237 / 0.24);
  }
  .run-head {
    display: flex;
    align-items: center;
    min-width: 0;
    font-size: 13px;
    line-height: 20px;
  }
  .slot {
    display: flex;
    width: 14px;
    flex: 0 0 14px;
    align-items: center;
    justify-content: center;
    margin-right: 6px;
  }
  .dot {
    position: relative;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #9068f7;
  }
  .name {
    flex-shrink: 0;
    margin-right: 8px;
    font-weight: 500;
  }
  .step {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .run-head > :global(svg) {
    margin-left: 4px;
  }
  .started {
    margin-top: 8px;
    font-size: 12px;
    line-height: 20px;
  }
  .started span {
    color: rgb(250 250 250 / 0.8);
    font-weight: 500;
  }
  .card {
    top: 84px;
    right: -720px;
    bottom: -60px;
    left: 20px;
    padding: 20px 24px 0;
    border-top: 0;
    border-radius: 0 0 12px 12px;
    opacity: 0.8;
  }
  .heading {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--pd-muted-fg);
  }
  .heading p {
    font-size: 12px;
    font-weight: 600;
    line-height: 16px;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }
  h2 {
    margin: 14px 0 0;
    font-size: 19px;
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.018em;
    text-wrap: pretty;
  }
  .summary {
    margin-top: 6px;
    color: var(--pd-muted-fg);
    font-size: 15px;
    line-height: 1.65;
    text-wrap: pretty;
  }
  .expanded .run {
    position: relative;
    inset: auto;
    padding: 14px 24px;
  }
  .expanded .card {
    position: relative;
    inset: auto;
    padding: 20px 24px;
  }
  @container (min-width: 300px) and (max-width: 420px) {
    .run {
      top: 18px;
    }
    .card {
      top: 92px;
    }
  }
  @container (max-width: 420px) {
    .expanded .run {
      padding: 12px 16px;
    }
    .expanded .card {
      padding: 16px 16px 18px;
    }
  }
</style>
