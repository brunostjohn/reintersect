<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { BlobatarAvatar } from "@reintersect/ui";
  import { AGENT } from "$lib/components/homepage/product/agent-fixtures";
  import { LEO, SAM } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();

  const queued = [
    { author: SAM, delay: "260ms", text: "Update the checklist test fixture." },
    { author: LEO, delay: "380ms", text: "Keep the order connect, board, invite." },
  ];
</script>

<div class="scene" class:expanded>
  <div class="run">
    <BlobatarAvatar id={AGENT.id} name={AGENT.name} class="size-7 shrink-0" />
    <span class="state">
      <span class="ft-shimmer">Cutting the checklist</span>
      <time>12s</time>
    </span>
  </div>
  <section class="queue">
    <div class="section">
      <span class="label"><Icon id="chevron-down" size={14} />2 Queued</span>
    </div>
    <div class="list">
      {#each queued as item (item.author.id)}
        <div class="item">
          <span class="slot">
            <PersonAvatar person={item.author} class="size-4 shrink-0" />
          </span>
          <span class="text ft-shimmer" style:--replay-delay={item.delay}>{item.text}</span>
          {#if expanded}
            <span class="actions"
              ><Icon id="send-horizontal" size={14} /><Icon id="x" size={14} /></span
            >
          {/if}
        </div>
      {/each}
    </div>
  </section>
  <div class="composer"><p>Ask anything</p></div>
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
  .run {
    position: absolute;
    top: 20px;
    right: -80px;
    left: 16px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border: 1px solid var(--pd-border);
    border-radius: 8px;
    background: var(--pd-bg);
  }
  .state {
    display: flex;
    min-width: 0;
    min-height: 24px;
    flex: 1;
    align-items: center;
    gap: 6px;
    padding: 2px 8px;
    border-radius: 6px;
    background: rgb(39 39 42 / 0.5);
    color: var(--pd-muted-fg);
    font-size: 13px;
    line-height: 20px;
    white-space: nowrap;
  }
  time {
    flex-shrink: 0;
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }
  .queue {
    position: absolute;
    top: 100px;
    right: -56px;
    left: 40px;
    padding: 4px 8px 6px;
    border: 1px solid rgb(161 161 170 / 0.1);
    border-bottom: 0;
    border-radius: 16px 16px 0 0;
    background: rgb(39 39 42 / 0.3);
  }
  .section {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2px 8px;
    border-radius: 6px;
    color: var(--pd-muted-fg);
    font-size: 12px;
    font-weight: 500;
    line-height: 16px;
  }
  .label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .list {
    margin-top: 2px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 8px;
  }
  .slot {
    display: flex;
    width: 16px;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
  }
  .text {
    min-width: 0;
    flex-grow: 1;
    color: var(--pd-muted-fg);
    font-size: 13px;
    line-height: 20px;
    white-space: nowrap;
  }
  .actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 8px;
    padding-left: 12px;
    color: var(--pd-muted-fg);
  }
  .composer {
    position: absolute;
    top: 188px;
    right: -80px;
    left: 16px;
    height: 120px;
    padding: 12px 16px 8px;
    border: 1px solid var(--pd-border);
    border-radius: 24px;
    background: rgb(9 9 11 / 0.5);
  }
  .composer p {
    color: var(--pd-muted-fg);
    font-size: 16px;
    line-height: 1.3;
  }
  .expanded .run {
    position: relative;
    inset: auto;
    width: auto;
  }
  .expanded .state {
    white-space: normal;
  }
  .expanded .queue {
    position: relative;
    inset: auto;
    width: auto;
    margin: 0 14px -14px;
  }
  .expanded .text {
    white-space: normal;
  }
  .expanded .composer {
    position: relative;
    inset: auto;
    width: auto;
    height: auto;
    min-height: 72px;
  }
  @container (max-width: 460px) {
    .expanded .queue {
      margin: 0 8px -14px;
    }
    .expanded .actions {
      padding-left: 8px;
    }
  }
</style>
