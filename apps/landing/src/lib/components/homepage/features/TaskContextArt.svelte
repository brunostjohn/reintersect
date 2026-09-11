<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { BlobatarAvatar } from "@reintersect/ui";
  import { AGENT, AGENT_OPENING } from "$lib/components/homepage/product/agent-fixtures";
  import { DECISION_TITLE, MAYA, TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import ProductProviderIcon from "$lib/components/homepage/product/ProductProviderIcon.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  <span class="chip ft-muted ft-pulse">
    <Icon id="corner-up-left" size={12} />
    <span>Started from</span>
    <span>{TITLE}</span>
  </span>

  <div class="decision">
    <p class="heading ft-muted">
      <Icon id="gavel" size={14} /><span class="ft-label">Decision</span>
    </p>
    <h3 class="title">{DECISION_TITLE}</h3>
  </div>

  {#if expanded}
    <p class="opening">{AGENT_OPENING}</p>
  {/if}

  <div class="run">
    <span class="glow"></span>
    <BlobatarAvatar id={AGENT.id} name={AGENT.name} class="size-7 shrink-0" />
    <span class="provider ft-muted"><ProductProviderIcon class="size-3.5" /></span>
    <span class="status ft-muted">
      <span class="ft-shimmer" style:--replay-delay="200ms">Reading the decision</span>
    </span>
    <span class="meta">
      <PersonAvatar person={MAYA} class="size-4 shrink-0" />
      <span class="owner ft-muted">{MAYA.name}</span>
      <time class="ft-muted">now</time>
      <span class="actions ft-muted"><Icon id="ellipsis" size={16} /></span>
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
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .chip {
    position: absolute;
    top: 6px;
    left: 20px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    border: 1px solid rgb(39 39 42 / 0.6);
    border-radius: 999px;
    background: rgb(9 9 11 / 0.6);
    font-size: 12px;
    line-height: 16px;
    white-space: nowrap;
  }
  .chip > :global(svg) {
    flex-shrink: 0;
  }
  .decision {
    position: absolute;
    top: 40px;
    left: 20px;
  }
  .heading {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .title {
    margin: 6px 0 0;
    color: var(--pd-fg);
    font-size: 19px;
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.018em;
    white-space: nowrap;
  }
  .opening {
    position: absolute;
    top: 112px;
    right: 28px;
    left: 28px;
    font-size: 16px;
    line-height: 1.65;
    text-wrap: pretty;
  }
  .run {
    position: absolute;
    top: 96px;
    right: -96px;
    left: 20px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border: 1px solid var(--pd-border);
    border-radius: 8px;
    background: var(--pd-bg);
  }
  .provider {
    display: none;
    flex-shrink: 0;
  }
  .meta {
    display: contents;
  }
  .owner {
    display: none;
    flex-shrink: 0;
    font-size: 13px;
    line-height: 20px;
  }
  .actions {
    display: grid;
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    place-items: center;
  }
  .glow {
    position: absolute;
    inset: -1px;
    border: 1px solid rgb(124 128 235 / 0.35);
    border-radius: inherit;
    box-shadow: 0 0 14px rgb(124 128 235 / 0.2);
  }
  .status {
    display: flex;
    min-width: 0;
    min-height: 24px;
    flex: 1;
    align-items: center;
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
  time {
    flex-shrink: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }
  .expanded .chip {
    position: relative;
    inset: auto;
    max-width: 100%;
    align-self: flex-start;
  }
  .expanded .chip > span:last-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .expanded .decision {
    position: relative;
    inset: auto;
  }
  .expanded .title {
    white-space: normal;
  }
  .expanded .opening {
    position: relative;
    inset: auto;
  }
  .expanded .run {
    position: relative;
    inset: auto;
    flex-wrap: wrap;
    row-gap: 8px;
  }
  .expanded .status {
    flex-basis: 140px;
  }
  .expanded .meta {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .expanded .provider {
    display: flex;
  }
  .expanded .owner {
    display: inline;
  }
  @container (min-width: 300px) {
    .provider {
      display: flex;
    }
    .chip {
      top: 12px;
    }
    .decision {
      top: 52px;
    }
    .run {
      top: 128px;
    }
  }
</style>
