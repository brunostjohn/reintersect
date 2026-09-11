<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import {
    CHECKLIST,
    DECISION_SUMMARY,
    DECISION_TITLE,
    MAYA,
  } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();

  const ACTIONS = CHECKLIST.map((item) => ({
    owner: item.owner,
    statement: `${item.text.charAt(0).toLowerCase()}${item.text.slice(1)}`,
  }));
</script>

<div class="scene" class:expanded>
  <section class="ft-fragment card">
    {#if expanded}
      <div class="heading">
        <Icon id="gavel" size={14} />
        <p>Decision</p>
      </div>
      <h2>{DECISION_TITLE}</h2>
      <p class="summary">{DECISION_SUMMARY}</p>
    {/if}
    <p class="section-label">Action items</p>
    {#each ACTIONS as action, index (action.owner.id)}
      <p class="action">
        <span class="mention" class:self={action.owner.id === MAYA.id}>
          <PersonAvatar person={action.owner} class="size-3.5 shrink-0" />
          <span>{action.owner.name}</span>
        </span>
        <span class:ft-shimmer={index === 2} style:--replay-delay="360ms"
          >will {action.statement}</span
        >
      </p>
    {/each}
    <div class="context-row">Context</div>
  </section>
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
  }
  .card {
    top: 14px;
    right: -420px;
    bottom: -48px;
    left: 20px;
    padding: 20px 24px 0;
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
    margin: 12px 0 0;
    font-size: 19px;
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.018em;
    text-wrap: pretty;
  }
  .summary {
    margin-top: 10px;
    color: var(--pd-muted-fg);
    font-size: 15px;
    line-height: 1.65;
    text-wrap: pretty;
  }
  .section-label {
    color: var(--pd-muted-fg);
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }
  .summary + .section-label {
    margin-top: 26px;
  }
  .action {
    margin-top: 10px;
    color: var(--pd-muted-fg);
    font-size: 14.5px;
    line-height: 1.5;
  }
  .section-label + .action {
    margin-top: 12px;
  }
  .mention {
    display: inline-flex;
    height: 1lh;
    max-width: 100%;
    align-items: center;
    gap: 4px;
    padding: 0 6px;
    border: 1px solid rgb(39 39 42 / 0.8);
    border-radius: 6px;
    vertical-align: middle;
    background: rgb(39 39 42 / 0.8);
    color: rgb(250 250 250 / 0.85);
    font-weight: 400;
    line-height: inherit;
  }
  .self {
    border-color: rgb(164 139 250 / 0.4);
    background: rgb(164 139 250 / 0.2);
    color: #dcd6fe;
  }
  .context-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 26px;
    padding: 6px 0;
    color: var(--pd-muted-fg);
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }
  .context-row::after {
    content: "";
    width: 0.4rem;
    height: 0.4rem;
    flex: none;
    border-right: 1px solid currentColor;
    border-bottom: 1px solid currentColor;
    transform: translateY(-0.1rem) rotate(45deg);
  }
  .expanded .card {
    position: relative;
    inset: auto;
    padding: 20px 24px;
  }
  .expanded .summary + .section-label {
    margin-top: 22px;
  }
  .expanded .context-row {
    margin-top: 20px;
  }
  @container (min-width: 300px) and (max-width: 420px) {
    .card {
      top: 18px;
    }
  }
  @container (max-width: 420px) {
    .expanded .card {
      padding: 16px 16px 18px;
    }
  }
</style>
