<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  {#if expanded}
    <div class="connection">
      <span class="plate"><Icon id="github" size={14} /></span>
      <strong>GitHub</strong>
      <span class="tell ft-muted"><Icon id="check" size={16} />Connected</span>
    </div>
  {/if}

  <div class="work ft-muted">
    <div class="step has-next">
      <Icon id="folder-open" size={16} />
      <span class="line"
        ><span>Opened <code>fathom/app</code>.</span></span
      >
    </div>
    <div class="step" class:has-next={expanded}>
      <Icon id="file-code" size={16} />
      <span class="line">
        <span>Edited <code>checklist.ts</code>.</span>
        <span class="diff ft-diff-add ft-mono ft-pulse">+9</span>
        <span class="diff ft-diff-remove ft-mono ft-pulse" style:--i="1">−41</span>
      </span>
    </div>

    {#if expanded}
      <div class="step">
        <Icon id="square-terminal" size={16} />
        <span class="line"
          ><span>Ran <code>pnpm test checklist</code> in 1.8s.</span></span
        >
      </div>
    {/if}

    <div class="pull">
      <span class="pull-heading">
        <strong class="ft-shimmer" style:--replay-delay="320ms"
          >Cut the checklist to three steps</strong
        >
        <span class="ft-pill">Draft</span>
        <Icon id="arrow-up-right" size={14} />
      </span>
      <span class="pull-meta">
        <Icon id="git-pull-request" size={12} /><span class="ft-mono">fathom/app #212</span
        ><span>·</span><span class="ft-mono">codex/checklist-three-steps</span>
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
  .connection {
    position: absolute;
    top: 32px;
    left: 28px;
    display: flex;
    width: 420px;
    align-items: center;
    gap: 14px;
    padding: 14px 20px;
    border-bottom: 1px solid rgb(39 39 42 / 0.6);
    font-size: 14px;
    font-weight: 500;
    line-height: 20px;
  }
  .plate {
    display: grid;
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    place-items: center;
    border-radius: 6px;
    background: var(--pd-bg);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.15);
  }
  .tell {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    font-size: 13px;
    font-weight: 400;
  }
  .work {
    position: absolute;
    top: 22px;
    right: -80px;
    left: 20px;
    font-size: 14px;
    line-height: 20px;
  }
  .step {
    position: relative;
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr);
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
    left: 7.5px;
    width: 1px;
    background: rgb(159 159 169 / 0.3);
  }
  .step > :global(svg) {
    margin-top: 2px;
  }
  .line {
    display: flex;
    align-items: baseline;
    gap: 6px;
    white-space: nowrap;
  }
  code {
    color: rgb(250 250 250 / 0.9);
    font-family: var(--pd-mono);
    font-size: 13px;
  }
  .diff {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .pull {
    margin-top: 12px;
    padding: 8px 12px;
    border: 1px solid var(--pd-border);
    border-radius: 6px;
    background: rgb(39 39 42 / 0.3);
    font-size: 12px;
    line-height: 16px;
  }
  .pull-heading {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .pull-heading strong {
    flex: 1;
    color: var(--pd-fg);
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
  }
  .pull-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
    font-size: 11px;
    white-space: nowrap;
  }
  .expanded .connection {
    position: relative;
    inset: auto;
    width: auto;
    padding: 0 0 14px;
  }
  .expanded .work {
    position: relative;
    inset: auto;
    width: auto;
  }
  .expanded .line {
    flex-wrap: wrap;
    row-gap: 4px;
    white-space: normal;
  }
  .expanded .pull-heading strong {
    white-space: normal;
  }
  .expanded .pull-meta {
    flex-wrap: wrap;
    row-gap: 2px;
    white-space: normal;
  }
  @container (min-width: 300px) {
    .work {
      top: 34px;
    }
  }
</style>
