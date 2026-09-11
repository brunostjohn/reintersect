<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { DECISION_TITLE, MAYA, TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();

  const sources = [TITLE, DECISION_TITLE];
</script>

<div class="scene" class:expanded>
  <div class="human">
    <span class="author">{MAYA.name}</span>
    <div class="row">
      <p>Why is the checklist three steps now?</p>
      <span class="face">
        <PersonAvatar person={MAYA} class="size-6 shrink-0" />
      </span>
    </div>
  </div>
  {#if expanded}
    <div class="step">
      <Icon id="book-open" size={16} />
      <span>Read the conversation and its Decision.</span>
    </div>
  {/if}
  <p class="answer ft-shimmer">
    Sam’s funnel showed under 15% after the board, so the team kept connect, board, and invite.
  </p>
  <div class="sources">
    {#each sources as source, index (source)}
      <span class="chip ft-pulse" style:--replay-delay="360ms" style:--i={index}>{source}</span>
    {/each}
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
  .human {
    position: absolute;
    top: 16px;
    right: 16px;
    left: 4px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
  }
  .author {
    margin-right: 56px;
    color: var(--pd-muted-fg);
    font-size: 11px;
    line-height: 16px;
    white-space: nowrap;
  }
  .row {
    display: flex;
    align-items: flex-start;
    justify-content: flex-end;
    gap: 8px;
  }
  .row p {
    padding: 10px 20px;
    border-radius: 24px;
    background: var(--pd-muted);
    font-size: 16px;
    line-height: 1.5;
    white-space: nowrap;
  }
  .face {
    display: flex;
    max-height: 48px;
    align-items: center;
    align-self: stretch;
  }
  .step {
    position: absolute;
    top: 112px;
    right: 28px;
    left: 28px;
    display: grid;
    grid-template-columns: 1rem minmax(0, 1fr);
    align-items: start;
    column-gap: 12px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    line-height: 20px;
  }
  .answer {
    position: absolute;
    top: 112px;
    right: -20px;
    left: 16px;
    font-size: 16px;
    line-height: 1.65;
  }
  .sources {
    position: absolute;
    top: 182px;
    right: -70px;
    left: 16px;
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .chip {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 6px;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--pd-muted);
    color: var(--pd-muted-fg);
    font-size: 11px;
    line-height: 16px;
  }
  .expanded .human {
    position: relative;
    inset: auto;
  }
  .expanded .row {
    max-width: 100%;
  }
  .expanded .row p {
    white-space: normal;
  }
  .expanded .step {
    position: relative;
    inset: auto;
  }
  .expanded .answer {
    position: relative;
    inset: auto;
    line-height: 26px;
  }
  .expanded .sources {
    position: relative;
    inset: auto;
    flex-wrap: wrap;
    row-gap: 6px;
    white-space: normal;
  }
  @container (max-width: 340px) {
    .scene:not(.expanded) .human {
      top: 20px;
    }
    .scene:not(.expanded) .answer {
      top: 118px;
    }
    .scene:not(.expanded) .sources {
      top: 212px;
    }
  }
</style>
