<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import ProductClaudeIcon from "$lib/components/homepage/product/ProductClaudeIcon.svelte";
  import ProductProviderIcon from "$lib/components/homepage/product/ProductProviderIcon.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  <div class="model">
    <span class="trigger">
      <span class="glyph"><ProductProviderIcon class="size-4" /></span>
      <span>GPT-5.5</span>
    </span>
    <span class="separator"></span>
    <span class="effort">High</span>
  </div>

  {#if expanded}
    <div class="menu">
      <span class="heading">OpenAI Codex</span>
      <span class="item">
        <span class="glyph"><ProductProviderIcon class="size-3.5" /></span>
        <span>GPT-5.5</span>
        <span class="tick"><Icon id="check" size={14} /></span>
      </span>
      <span class="heading">Claude Code</span>
      <span class="item">
        <span class="glyph"><ProductClaudeIcon class="size-3.5" /></span>
        <span>Claude Opus 4.5</span>
      </span>
    </div>
  {/if}

  <div class="providers">
    <div class="row">
      <span class="glyph"><ProductProviderIcon class="size-4" /></span>
      <span class="details">
        <span class="name ft-shimmer" style:--replay-delay="200ms">ChatGPT</span>
        <span class="meta ft-shimmer" style:--replay-delay="200ms">Connected 3 weeks ago</span>
      </span>
    </div>
    <div class="row">
      <span class="glyph"><ProductClaudeIcon class="size-4" /></span>
      <span class="details"><span class="name">Claude</span></span>
      <span class="connect ft-pulse">Connect</span>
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
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 16px 24px;
    align-items: start;
  }
  .glyph {
    display: flex;
    flex-shrink: 0;
    color: var(--pd-muted-fg);
  }
  .model {
    position: absolute;
    top: 0;
    left: 4px;
    display: flex;
    height: 40px;
    align-items: center;
    white-space: nowrap;
    font-size: 14px;
    font-weight: 500;
    line-height: 20px;
  }
  .trigger {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 16px;
  }
  .trigger .glyph {
    color: var(--pd-fg);
  }
  .separator {
    width: 1px;
    height: 16px;
    background: var(--pd-border);
  }
  .effort {
    padding: 0 16px;
  }
  .menu {
    position: absolute;
    top: 56px;
    left: 12px;
    width: max-content;
    min-width: 128px;
    padding: 4px;
    border: 1px solid rgb(250 250 250 / 0.15);
    border-radius: 12px;
    background: #18181b;
    box-shadow:
      0 10px 15px -3px rgb(0 0 0 / 0.45),
      0 4px 6px -4px rgb(0 0 0 / 0.45);
  }
  .heading {
    display: block;
    padding: 6px 8px;
    color: var(--pd-muted-fg);
    font-size: 12px;
    font-weight: 500;
    line-height: 16px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 12px;
    line-height: 20px;
  }
  .tick {
    display: flex;
    margin-left: auto;
  }
  .providers {
    position: absolute;
    top: 36px;
    right: -400px;
    left: 20px;
    border: 1px solid rgb(159 159 169 / 0.2);
    border-radius: 12px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px 20px;
  }
  .row + .row {
    border-top: 1px solid rgb(39 39 42 / 0.7);
  }
  .details {
    display: flex;
    min-width: 0;
    flex: 1;
    flex-direction: column;
  }
  .name {
    font-size: 14px;
    font-weight: 500;
    line-height: 20px;
  }
  .meta {
    margin-top: 1px;
    color: var(--pd-muted-fg);
    font-size: 13px;
    line-height: 20px;
  }
  .connect {
    display: inline-flex;
    height: 32px;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    padding: 0 12px;
    border: 1px solid var(--pd-border);
    border-radius: 999px;
    background: var(--pd-bg);
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
  }
  .expanded .model {
    position: relative;
    inset: auto;
    grid-area: 1 / 1;
  }
  .expanded .menu {
    position: relative;
    inset: auto;
    grid-area: 2 / 1;
  }
  .expanded .providers {
    position: relative;
    inset: auto;
    grid-area: 1 / 2 / 3 / 3;
  }
  @container (max-width: 520px) {
    .expanded {
      grid-template-columns: minmax(0, 1fr);
    }
    .expanded .providers {
      grid-area: 3 / 1;
    }
  }
  @container (min-width: 300px) {
    .model {
      top: 8px;
    }
    .providers {
      top: 56px;
    }
  }
</style>
