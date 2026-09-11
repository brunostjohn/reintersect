<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { AGENT_OPENING } from "$lib/components/homepage/product/agent-fixtures";
  import { PEOPLE, TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  {#if expanded}
    <span class="chip">
      <Icon id="corner-up-left" size={12} /><span class="chip-lead">Started from</span
      ><span class="chip-title">{TITLE}</span>
    </span>
    <p class="opening">{AGENT_OPENING}</p>
  {/if}
  <div class="chain">
    <div class="summary">
      <span class="summary-label">Worked for 8s.</span><Icon id="chevron-down" size={16} />
    </div>
    <div class="step has-next">
      <span class="icon"><Icon id="book-open" size={16} /></span>
      <span class="label ft-shimmer">Read the conversation and its Decision.</span>
    </div>
    <div class="step" class:has-next={!expanded}>
      <span class="icon"><Icon id="users" size={16} /></span>
      <span class="label repliers ft-shimmer" style:--replay-delay="240ms">
        Read 3 replies from
        <span class="faces">
          {#each PEOPLE as person (person.id)}
            <PersonAvatar {person} class="size-4 shrink-0" />
          {/each}
        </span>
        Maya, Leo, and Sam.
      </span>
    </div>
    {#if !expanded}
      <div class="step has-next">
        <span class="icon"><Icon id="folder-open" size={16} /></span>
        <span class="label">Opened <span class="subject">fathom/app</span>.</span>
      </div>
      <div class="step roomy">
        <span class="icon"><Icon id="file-code" size={16} /></span>
        <span class="label">Read <span class="subject">onboarding/checklist.ts</span>.</span>
      </div>
    {/if}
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
    top: 16px;
    left: 28px;
    display: inline-flex;
    max-width: 100%;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    border: 1px solid rgb(39 39 42 / 0.6);
    border-radius: 999px;
    background: rgb(9 9 11 / 0.6);
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
  }
  .chip-lead {
    flex-shrink: 0;
  }
  .chip-title,
  .summary-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chip-title {
    max-width: 220px;
  }
  .opening {
    position: absolute;
    top: 54px;
    right: 32px;
    left: 28px;
    font-size: 16px;
    line-height: 1.65;
  }
  .chain {
    position: absolute;
    top: 26px;
    right: -200px;
    left: 20px;
    color: var(--pd-muted-fg);
  }
  .summary {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 12px;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    line-height: 20px;
  }
  .summary > :global(svg) {
    flex-shrink: 0;
    transform: rotate(180deg);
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
  .icon {
    display: inline-flex;
    width: 16px;
    height: 20px;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
  }
  .label {
    display: block;
    min-width: 0;
    overflow: hidden;
    font-size: 14px;
    line-height: 20px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .subject {
    color: rgb(250 250 250 / 0.9);
  }
  .subject {
    font-family: var(--pd-mono);
    font-size: 13px;
  }
  .repliers {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .faces {
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .faces > :global(:not(:first-child)) {
    margin-left: -8px;
  }
  .roomy {
    display: none;
  }
  .expanded .chip {
    position: relative;
    inset: auto;
    align-self: flex-start;
  }
  .expanded .opening {
    position: relative;
    inset: auto;
  }
  .expanded .chain {
    position: relative;
    inset: auto;
  }
  .expanded .label {
    overflow: visible;
    white-space: normal;
    text-overflow: clip;
  }
  .expanded .repliers {
    flex-wrap: wrap;
    row-gap: 4px;
  }
  @container (min-width: 300px) {
    .roomy {
      display: grid;
    }
  }
</style>
