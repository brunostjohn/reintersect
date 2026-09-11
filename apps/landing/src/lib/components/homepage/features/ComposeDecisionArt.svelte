<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import {
    DECISION_SUMMARY,
    DECISION_TITLE,
    MAYA,
  } from "$lib/components/homepage/product/fixtures";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();

  const stages = [
    "Gathering the conversation",
    "Extracting relevant context",
    "Composing the decision",
  ];
</script>

<div class="scene" class:expanded>
  <div class="actions">
    <span class="icon"><Icon id="smile-plus" size={16} /></span>
    <span class="icon resolve ft-press">
      <Icon id="gavel" size={16} />
      <span class="ft-ping" style:--replay-delay="140ms"></span>
    </span>
    <span class="icon"><Icon id="bot" size={16} /></span>
  </div>
  <svg
    class="cursor ft-press"
    width="25"
    height="31"
    viewBox="0 0 25 31"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M2 1.5V24L8.2 18.4L13.2 29L17.3 27L12.4 17L21.2 16.6L2 1.5Z"
      fill="#090909"
      stroke="white"
      stroke-width="1.3"
      stroke-linejoin="round"
    />
  </svg>
  <section class="ft-fragment decision">
    <div class="heading ft-label">
      <Icon id="gavel" size={14} /><span>Decision</span><Icon id="ellipsis" size={16} />
    </div>
    <h3 class="ft-shimmer" style:--replay-delay="320ms">{DECISION_TITLE}</h3>
    <p class="summary">{DECISION_SUMMARY}</p>
  </section>
  {#if expanded}
    <div class="run">
      <div class="run-heading">
        <span class="dot"></span>
        <strong class="ft-shimmer" style:--replay-delay="560ms">Resolving</strong>
        <span class="current">composing the decision</span>
        <Icon id="chevron-down" size={14} />
      </div>
      <div class="stages">
        {#each stages as stage, index (stage)}
          <div class="stage" class:active={index === 2} class:complete={index < 2}>
            <span></span>{stage}
          </div>
        {/each}
      </div>
      <p class="started">Started by <strong>{MAYA.name}</strong> just now.</p>
    </div>
  {/if}
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
  }
  .expanded {
    position: relative;
    display: grid;
    align-items: start;
    gap: 14px;
    grid-template-areas:
      "actions actions"
      "decision run";
    grid-template-columns: minmax(0, 1fr) minmax(0, 292px);
  }
  .actions {
    position: absolute;
    top: 16px;
    left: 20px;
    display: flex;
    align-items: center;
    color: var(--pd-muted-fg);
  }
  .icon {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: 999px;
  }
  .resolve {
    background: var(--pd-muted);
    color: var(--pd-fg);
  }
  .cursor {
    position: absolute;
    z-index: 3;
    top: 34px;
    left: 68px;
    transform-origin: 2px 1.5px;
    filter: drop-shadow(0 2px 2px rgb(0 0 0 / 0.5));
  }
  .decision {
    right: -400px;
    left: 20px;
    top: 58px;
    padding: 20px 24px;
  }
  .heading {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 16px;
  }
  .heading > :global(svg:last-child) {
    margin-left: auto;
  }
  h3 {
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
    white-space: nowrap;
  }
  .expanded .summary {
    white-space: normal;
  }
  .run {
    position: absolute;
    top: 16px;
    right: -30px;
    left: 474px;
    padding: 12px 14px;
    border: 1px solid rgb(144 104 247 / 0.25);
    border-radius: 12px;
    background: var(--pd-bg);
    color: var(--pd-muted-fg);
    font-size: 13px;
    line-height: 20px;
    box-shadow:
      0 0 0 1px rgb(144 104 247 / 0.28),
      0 0 18px -6px rgb(119 58 237 / 0.24);
  }
  .run-heading {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .run-heading strong {
    font-weight: 500;
  }
  .run-heading > :global(svg) {
    transform: rotate(180deg);
  }
  .dot {
    width: 8px;
    height: 8px;
    flex-shrink: 0;
    border-radius: 50%;
    background: #9068f7;
  }
  .current {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .stages {
    display: grid;
    gap: 12px;
    margin: 12px 0 0 4px;
  }
  .stage {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    color: rgb(159 159 169 / 0.6);
  }
  .stage + .stage::before {
    content: "";
    position: absolute;
    top: -12px;
    left: 3.5px;
    width: 1px;
    height: 12px;
    background: var(--pd-border);
  }
  .stage > span {
    width: 8px;
    height: 8px;
    flex-shrink: 0;
    border: 1px solid rgb(159 159 169 / 0.35);
    border-radius: 50%;
  }
  .complete {
    color: var(--pd-muted-fg);
  }
  .complete > span {
    border-color: transparent;
    background: rgb(159 159 169 / 0.7);
  }
  .active {
    color: var(--pd-fg);
    font-weight: 500;
  }
  .active > span {
    border-color: transparent;
    background: #9068f7;
  }
  .started {
    margin-top: 8px;
    font-size: 12px;
  }
  .started strong {
    color: rgb(250 250 250 / 0.8);
    font-weight: 500;
  }
  .expanded .actions {
    position: relative;
    inset: auto;
    grid-area: actions;
  }
  .expanded .cursor {
    top: 18px;
    right: auto;
    bottom: auto;
    left: 48px;
    grid-area: actions;
  }
  .expanded .decision {
    position: relative;
    inset: auto;
    width: auto;
    grid-area: decision;
  }
  .expanded .run {
    position: relative;
    inset: auto;
    grid-area: run;
  }
  @container (max-width: 520px) {
    .expanded {
      grid-template-areas:
        "actions"
        "decision"
        "run";
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
