<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { BlobatarAvatar } from "@reintersect/ui";
  import { AGENT } from "$lib/components/homepage/product/agent-fixtures";
  import { MAYA } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import ProductProviderIcon from "$lib/components/homepage/product/ProductProviderIcon.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  <div class="run">
    <BlobatarAvatar id={AGENT.id} name={AGENT.name} class="size-7 shrink-0" />
    <span class="provider"><ProductProviderIcon class="size-3.5" /></span>
    <span class="status">
      <span class="ft-shimmer" style:--replay-delay="520ms"
        >Opened a draft PR for the checklist</span
      >
      <Icon id="circle-check-big" size={14} class="ft-pulse" />
    </span>
    {#if expanded}
      <PersonAvatar person={MAYA} class="size-4 shrink-0" />
      <span class="owner">{MAYA.name}</span>
      <time>now</time>
    {/if}
  </div>
  {#if expanded}
    <div class="chain">
      <div class="step has-next">
        <Icon id="file-code" size={16} />
        <span
          >Edited <code>onboarding/checklist.ts</code>. <span class="ft-diff-add">+9</span>
          <span class="ft-diff-remove">−41</span></span
        >
      </div>
      <div class="step has-next">
        <Icon id="file-code" size={16} />
        <span
          >Edited <code>checklist.test.ts</code>. <span class="ft-diff-add">+12</span>
          <span class="ft-diff-remove">−20</span></span
        >
      </div>
      <div class="step">
        <Icon id="square-terminal" size={16} />
        <span>Ran <code>pnpm analytics:export</code> in 2.1s.</span>
      </div>
    </div>
  {/if}
  <div class="terminal ft-mono">
    <div class="head"><span>/reintersect/workspaces/fathom-app</span><span>2.1s</span></div>
    <code class="command">$ pnpm analytics:export checklist</code>
    <pre><span class="ok">✓</span> wrote checklist-completion.csv

   Checklist  7 steps
        Rows  <span class="ft-shimmer" style:--replay-delay="220ms">7 written</span>
   Start at  14:02:11
   Duration  2.10s</pre>
    <div class="foot">
      <Icon id="check" size={12} />Completed<span>Download checklist-completion.csv</span>
    </div>
  </div>
  <div class="pull">
    <span class="pull-heading">
      <strong>Cut the checklist to three steps</strong>
      <span class="ft-pill">Draft</span>
      <Icon id="arrow-up-right" size={14} />
    </span>
    <span class="pull-meta ft-mono">
      <Icon id="git-pull-request" size={12} /><span>fathom/app #212</span><span>·</span>
      <span>codex/checklist-three-steps</span>
    </span>
  </div>
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
  }
  .expanded {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: start;
    gap: 14px;
  }
  .run {
    position: absolute;
    z-index: 1;
    top: 20px;
    right: -60px;
    left: 24px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border: 1px solid var(--pd-border);
    border-radius: 8px;
    background: var(--pd-bg);
  }
  .provider {
    display: flex;
    flex-shrink: 0;
    color: var(--pd-muted-fg);
  }
  .status {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 24px;
    align-items: center;
    gap: 6px;
    padding: 2px 8px;
    border-radius: 6px;
    background: rgb(39 39 42 / 0.5);
    font-size: 13px;
    line-height: 20px;
  }
  .status > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status > :global(svg) {
    color: #c4b5fd;
  }
  .owner {
    flex-shrink: 0;
    color: var(--pd-muted-fg);
    font-size: 13px;
  }
  time {
    flex-shrink: 0;
    color: var(--pd-muted-fg);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .chain {
    position: absolute;
    top: 82px;
    right: 28px;
    left: 340px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    line-height: 20px;
  }
  .step {
    position: relative;
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr);
    align-items: start;
    gap: 12px;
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
  .step > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .step code {
    color: rgb(250 250 250 / 0.9);
    font-size: 13px;
  }
  .terminal {
    position: absolute;
    top: 70px;
    left: 24px;
    width: 470px;
    overflow: hidden;
    border: 1px solid rgb(255 255 255 / 0.1);
    border-radius: 8px;
    background: #18181b;
    color: #f4f4f5;
  }
  .head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 12px 0;
    color: #71717a;
    font-size: 11px;
  }
  .command {
    display: block;
    padding: 8px 12px;
    border-bottom: 1px solid rgb(255 255 255 / 0.1);
    font-size: 12px;
    line-height: 20px;
  }
  .terminal pre {
    padding: 8px 12px;
    font: inherit;
    font-size: 12px;
    line-height: 18px;
    white-space: pre;
  }
  .ok {
    color: #4ade80;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px 12px;
    border-top: 1px solid rgb(255 255 255 / 0.1);
    color: #a1a1aa;
    font-family: "Geist Variable", "Geist Fallback", sans-serif;
    font-size: 11px;
  }
  .foot > span {
    margin-left: auto;
  }
  .pull {
    position: absolute;
    top: 296px;
    right: -60px;
    left: 24px;
    padding: 8px 12px;
    border: 1px solid var(--pd-border);
    border-radius: 6px;
    background: rgb(39 39 42 / 0.3);
    color: var(--pd-muted-fg);
  }
  .pull-heading {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .pull-heading strong {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--pd-fg);
    font-size: 13px;
    font-weight: 500;
    line-height: 20px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pull-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    margin-top: 4px;
    font-size: 11px;
    line-height: 16px;
  }
  .pull-meta > span {
    flex-shrink: 0;
    white-space: nowrap;
  }
  .pull-meta > span:last-child {
    flex-shrink: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .expanded .run {
    position: relative;
    inset: auto;
    grid-column: 1 / -1;
  }
  .expanded .chain {
    position: relative;
    inset: auto;
    grid-column: 1 / -1;
  }
  .expanded .step > span {
    overflow: visible;
    white-space: normal;
  }
  .expanded .terminal {
    position: relative;
    inset: auto;
    width: auto;
  }
  .expanded .head > span:first-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .expanded .terminal pre {
    white-space: pre-wrap;
  }
  .expanded .pull {
    position: relative;
    inset: auto;
  }
  @container (max-width: 520px) {
    .expanded {
      grid-template-columns: minmax(0, 1fr);
    }
    .expanded .run {
      flex-wrap: wrap;
      row-gap: 6px;
    }
    .expanded .status {
      order: 1;
      flex-basis: 100%;
    }
    .expanded .status > span {
      overflow: visible;
      white-space: normal;
    }
  }
</style>
