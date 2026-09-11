<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { LEO, SAM } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import {
    reactionBorder,
    reactionCountColour,
  } from "$lib/components/homepage/product/reaction-palettes";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  {#if expanded}
    <span class="here"><span class="dot"></span>3 here</span>
  {/if}
  <div class="typing">
    <PersonAvatar person={LEO} class="size-6 shrink-0" />
    <span class="typing-text ft-shimmer">{LEO.name} is typing…</span>
  </div>
  <article class="reply ft-pulse" style:--replay-delay="300ms">
    <div class="author">
      <PersonAvatar person={SAM} class="size-6 shrink-0" />
      <p class="name">{SAM.name}</p>
      <p class="time">now</p>
    </div>
    <p class="body ft-shimmer" style:--replay-delay="420ms">
      One thing: the extension sets up the Chrome import, so the board’s empty state has to link to
      it.
    </p>
    {#if expanded}
      <div class="reactions">
        <span class="chip" style:--reaction-border={reactionBorder("👍")}>
          <span class="chip-inner"
            ><span class="emoji">👍</span
            ><span class="count" style:--reaction-count={reactionCountColour("👍")}>2</span></span
          >
        </span>
        <span class="picker"><Icon id="smile-plus" size={16} /></span>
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
    gap: 12px;
  }
  .here {
    position: absolute;
    top: 14px;
    left: 28px;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 6px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    white-space: nowrap;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: #22c55e;
  }
  .typing {
    position: absolute;
    top: 18px;
    left: 20px;
    display: flex;
    align-items: center;
    color: var(--pd-muted-fg);
    font-size: 12px;
    white-space: nowrap;
  }
  .typing-text {
    margin-left: 8px;
  }
  .reply {
    position: absolute;
    top: 50px;
    left: 20px;
    display: flex;
    width: 900px;
    flex-direction: column;
    gap: 8px;
    padding-block: 16px;
    border: 1px solid var(--pd-border);
    border-radius: 8px;
    background: rgb(39 39 42 / 0.5);
    box-shadow: inset 0 0 0 2px #a48bfa;
  }
  .author {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-inline: 16px;
  }
  .name {
    font-size: 14px;
    font-weight: 500;
    line-height: 1;
  }
  .time {
    color: var(--pd-muted-fg);
    font-size: 14px;
    line-height: 1;
  }
  .body {
    margin: 4px 0;
    padding-inline: 16px;
    font-size: 16px;
    line-height: 1.65;
  }
  .reactions {
    display: flex;
    min-height: 28px;
    align-items: center;
    padding-inline: 16px;
  }
  .chip {
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 2px;
    padding: 2px;
    border-radius: 6px;
    background: linear-gradient(to left bottom, var(--reaction-border));
  }
  .chip-inner {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 8px;
    border-radius: 4px;
    background: var(--pd-muted);
  }
  .emoji {
    font-size: 14px;
    line-height: 1;
  }
  .count {
    min-width: 1ch;
    color: var(--reaction-count);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    text-align: center;
  }
  .picker {
    display: inline-flex;
    width: 28px;
    height: 28px;
    align-items: center;
    justify-content: center;
    padding: 4px;
    border-radius: 999px;
    color: var(--pd-muted-fg);
  }
  .expanded .here {
    position: relative;
    inset: auto;
    align-self: flex-start;
  }
  .expanded .typing {
    position: relative;
    inset: auto;
    align-self: flex-start;
  }
  .expanded .reply {
    position: relative;
    inset: auto;
    width: auto;
  }
</style>
