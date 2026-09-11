<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { BlobatarAvatar } from "@reintersect/ui";
  import { AGENT } from "$lib/components/homepage/product/agent-fixtures";
  import { MAYA, SAM, SOURCE_TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import ProductProviderIcon from "$lib/components/homepage/product/ProductProviderIcon.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();

  const shared = [SAM, MAYA];
  const copyId = `${AGENT.id}-copy`;
</script>

<div class={["scene", { expanded }]}>
  <div class="rows">
    <div class="row">
      <BlobatarAvatar id={AGENT.id} name={AGENT.name} class="size-8 shrink-0" />
      <div class="body">
        <p class="title">{SOURCE_TITLE}</p>
        <div class="meta">
          <span class="meta-chip"><ProductProviderIcon class="size-3" />GPT-5.5</span>
        </div>
      </div>
      <span class="faces">
        {#each shared as person (person.id)}
          <PersonAvatar {person} class="size-5 shrink-0" />
        {/each}
      </span>
      <time>Tuesday</time>
    </div>
    <div class="row divided">
      <BlobatarAvatar id={copyId} name={AGENT.name} class="size-8 shrink-0" />
      <div class="body">
        <p class="title ft-shimmer" style:--replay-delay="300ms">
          Turn this into the changelog entry.
        </p>
        <div class="meta">
          <span class="meta-chip"><ProductProviderIcon class="size-3" />GPT-5.5</span>
        </div>
      </div>
      <time>now</time>
    </div>
  </div>
  <span class="chip ft-pulse"><Icon id="copy" size={12} />Copied from a shared conversation</span>
  <div class="file">
    <span class="plate"><Icon id="file" size={16} /></span>
    <span class="detail">
      <span class="name">funnel-notes.md</span>
      <span class="kind">Markdown · 4 KB</span>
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
    gap: 12px;
  }
  .rows {
    position: absolute;
    top: 20px;
    right: -400px;
    left: 8px;
  }
  .row {
    display: flex;
    height: 56px;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
  }
  .divided {
    border-top: 1px solid var(--pd-border);
  }
  .body {
    min-width: 0;
    flex: 1;
  }
  .title {
    font-size: 14px;
    font-weight: 500;
    line-height: 20px;
    white-space: nowrap;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
    color: var(--pd-muted-fg);
  }
  .meta-chip {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 4px;
    padding: 2px 6px;
    border: 1px solid rgb(161 161 170 / 0.2);
    border-radius: 4px;
    font-size: 11px;
    line-height: 1;
    white-space: nowrap;
  }
  .faces {
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .faces > :global(:not(:first-child)) {
    margin-left: -8px;
  }
  .faces > :global(*) {
    box-shadow: 0 0 0 2px #100f13;
  }
  time {
    width: 76px;
    flex-shrink: 0;
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .chip {
    position: absolute;
    top: 158px;
    left: 24px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    border: 1px solid rgb(39 39 42 / 0.6);
    border-radius: 999px;
    background: rgb(9 9 11 / 0.6);
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
    white-space: nowrap;
  }
  .file {
    position: absolute;
    top: 198px;
    left: 24px;
    display: flex;
    width: max-content;
    min-width: 160px;
    height: 64px;
    align-items: center;
    gap: 10px;
    padding: 0 10px;
    border: 1px solid rgb(39 39 42 / 0.7);
    border-radius: 12px;
    background: rgb(39 39 42 / 0.45);
  }
  .plate {
    display: grid;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    place-items: center;
    border-radius: 8px;
    background: rgb(9 9 11 / 0.7);
    color: var(--pd-muted-fg);
  }
  .detail {
    display: flex;
    min-width: 0;
    flex: 1;
    flex-direction: column;
  }
  .name {
    font-size: 13px;
    font-weight: 500;
    line-height: 20px;
    white-space: nowrap;
  }
  .kind {
    color: var(--pd-muted-fg);
    font-size: 11px;
    line-height: 16px;
    white-space: nowrap;
  }
  .expanded .rows {
    position: relative;
    inset: auto;
    width: auto;
  }
  .expanded .row {
    padding: 0;
  }
  .expanded .title {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .expanded .chip {
    position: relative;
    inset: auto;
    align-self: start;
    max-width: 100%;
    white-space: normal;
  }
  .expanded .file {
    position: relative;
    inset: auto;
    align-self: start;
    max-width: 100%;
  }
  @container (max-width: 520px) {
    .expanded time {
      width: auto;
    }
  }
</style>
