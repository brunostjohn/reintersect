<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { LEO, MAYA, PEOPLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  <div class="activity">
    <h3>Activity</h3>
    <span class="count">
      <span class="faces">
        {#each PEOPLE as person (person.id)}
          <PersonAvatar {person} class="size-4 shrink-0" />
        {/each}
      </span>
      <span class="ft-shimmer" style:--replay-delay="120ms">3 replies</span>
    </span>
    {#if expanded}
      <span class="here"><i></i>3 here</span>
    {/if}
  </div>
  <article class="reply">
    <div class="author">
      <PersonAvatar person={LEO} class="size-6 shrink-0" />
      <strong>{LEO.name}</strong><time>12m</time>
    </div>
    {#if expanded}
      <p class="ft-shimmer" style:--replay-delay="300ms">
        Alerts and the extension are why people come back.
      </p>
      <div class="subreply">
        <div class="author">
          <PersonAvatar person={MAYA} class="size-6 shrink-0" />
          <strong>{MAYA.name}</strong><time>10m</time>
        </div>
        <p class="ft-shimmer" style:--replay-delay="520ms">Do we know which steps people finish?</p>
      </div>
    {:else}
      <div class="file">
        <Icon id="file-text" size={16} />
        <div>
          <span class="ft-shimmer" style:--replay-delay="320ms">new-workspaces-w32.csv</span>
          <small>18 KB</small>
        </div>
        <span class="file-actions"
          ><Icon id="download" size={16} /><Icon id="link-2" size={16} /></span
        >
      </div>
    {/if}
  </article>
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
  .activity {
    position: absolute;
    top: 14px;
    right: -20px;
    left: 20px;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h3 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    line-height: 28px;
  }
  .count {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-left: 4px;
    white-space: nowrap;
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
  }
  .faces {
    display: flex;
    align-items: center;
  }
  .faces > :global(:not(:first-child)) {
    margin-left: -8px;
  }
  .here {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    white-space: nowrap;
  }
  .here i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #22c55e;
  }
  .reply {
    position: absolute;
    z-index: 1;
    top: 56px;
    left: 20px;
    display: flex;
    width: 440px;
    flex-direction: column;
    gap: 8px;
    padding: 16px;
    border: 1px solid var(--pd-border);
    border-radius: 8px;
    background: rgb(39 39 42 / 0.5);
  }
  .author {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .author strong {
    font-size: 14px;
    font-weight: 500;
    line-height: 14px;
  }
  .author time {
    font-size: 12px;
    line-height: 16px;
    color: var(--pd-muted-fg);
  }
  .reply p {
    margin: 4px 0;
    line-height: 1.65;
  }
  .file {
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: 320px;
    padding: 8px 12px;
    border: 1px solid var(--pd-border);
    border-radius: 8px;
    background: rgb(39 39 42 / 0.5);
    color: var(--pd-muted-fg);
    line-height: 1;
  }
  .file > div {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    color: var(--pd-fg);
    font-size: 14px;
    line-height: 20px;
  }
  .file small {
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
  }
  .file-actions {
    display: flex;
    gap: 4px;
    margin-left: auto;
    padding-left: 8px;
  }
  .file-actions > :global(svg) {
    box-sizing: content-box;
    padding: 6px;
  }
  .subreply {
    margin: 6px -16px 0;
    padding: 12px 16px 0;
    border-top: 1px solid var(--pd-border);
  }
  .subreply p {
    margin: 0;
    padding: 8px 0 0 32px;
  }
  .expanded .activity {
    position: relative;
    inset: auto;
    flex-wrap: wrap;
    row-gap: 4px;
  }
  .expanded .reply {
    position: relative;
    inset: auto;
    width: auto;
  }
</style>
