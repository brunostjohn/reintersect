<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { AGENT_RESPONSE } from "$lib/components/homepage/product/agent-fixtures";
  import { LEO, SAM } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  <div class="thread">
    <div class="message">
      <span class="author">{LEO.name}</span>
      <div class="row">
        <p><span class="ft-shimmer">Keep the order connect, board, invite.</span></p>
        <PersonAvatar person={LEO} class="size-6 shrink-0" />
      </div>
      <span class="reactions ft-pulse" style:--replay-delay="520ms">
        <span class="chip"
          ><span class="chip-inner"
            ><span class="emoji">🥳</span><span class="count">1</span></span
          ></span
        >
        <span class="picker"><Icon id="smile-plus" size={14} /></span>
      </span>
    </div>

    {#if expanded}
      <p class="assistant">{AGENT_RESPONSE}</p>
    {/if}

    <div class="message">
      <span class="author">{SAM.name}</span>
      <div class="row">
        <p>
          <span class="ft-shimmer" style:--replay-delay="300ms"
            >Update the fixture instead of deleting the test.</span
          >
        </p>
        <PersonAvatar person={SAM} class="size-6 shrink-0" />
      </div>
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
  }
  .thread {
    position: absolute;
    top: -30px;
    right: 6px;
    width: 284px;
  }
  .message {
    display: flex;
    width: 100%;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
  }
  .message + .message {
    margin-top: 6px;
  }
  .author {
    max-width: 75%;
    margin-right: 56px;
    color: var(--pd-muted-fg);
    font-size: 11px;
    line-height: 1.5;
  }
  .row {
    display: flex;
    width: 100%;
    align-items: flex-start;
    justify-content: flex-end;
    gap: 8px;
  }
  .row p {
    max-width: calc(85% - 32px);
    padding: 10px 20px;
    border-radius: 24px;
    background: var(--pd-muted);
    font-size: 16px;
    line-height: 1.5;
  }
  .reactions {
    display: flex;
    min-height: 24px;
    align-items: center;
    justify-content: flex-end;
    margin-right: 32px;
  }
  .chip {
    display: flex;
    align-items: center;
    margin: 2px;
    padding: 2px;
    border-radius: 6px;
    background: linear-gradient(to left bottom, #f6ae22a0, #71373da0, #f7ebbfa0);
  }
  .chip-inner {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 6px;
    border-radius: 4px;
    background: var(--pd-muted);
  }
  .emoji {
    font-size: 12px;
    line-height: 1;
  }
  .count {
    min-width: 1ch;
    color: #ffffec;
    font-size: 11px;
    line-height: 1;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .picker {
    display: flex;
    width: 24px;
    height: 24px;
    align-items: center;
    justify-content: center;
    margin-right: 2px;
    border-radius: 999px;
    color: var(--pd-muted-fg);
  }
  .assistant {
    margin-top: 16px;
    color: var(--pd-fg);
    font-size: 16px;
    line-height: 1.65;
    text-wrap: pretty;
  }
  .expanded .thread {
    position: relative;
    inset: auto;
    display: flex;
    width: auto;
    flex-direction: column;
    gap: 14px;
  }
  .expanded .assistant {
    margin-top: 0;
  }
  .expanded .row p {
    max-width: min(440px, calc(100% - 32px));
  }
  @container (min-width: 300px) {
    .thread {
      top: -10px;
      right: 14px;
      width: 426px;
    }
    .message + .message {
      margin-top: 18px;
    }
  }
</style>
