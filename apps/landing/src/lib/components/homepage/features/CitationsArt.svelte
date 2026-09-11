<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { SAM, SOURCE_TITLE, TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class={["scene", { expanded }]}>
  <div class="document">
    <h3>{SOURCE_TITLE}</h3>
    <p>Everything after the board is <span class="cited ft-pulse">under 15%</span>.</p>
  </div>

  <div class="popover">
    <div class="head"><span>1 citation</span><span>{TITLE}</span></div>
    <div class="sources">
      <div class="source">
        <span class="rail">
          <PersonAvatar person={SAM} class="size-5 shrink-0" />
          <span></span>
        </span>
        <span class="body">
          <span class="byline">
            <span class="who">{SAM.name}</span><span>posted</span><time>Tuesday</time>
          </span>
          <p class="quote">
            Connect a source 91%, invite 68%, create a board 44%. After the board,
            <mark class="ft-shimmer" style:--replay-delay="300ms">under 15%</mark>.
          </p>
        </span>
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
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .document {
    position: absolute;
    top: 18px;
    right: -420px;
    left: 20px;
  }
  h3 {
    color: rgb(250 250 250 / 0.9);
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.01em;
  }
  .document p {
    margin-top: 4px;
    color: var(--pd-muted-fg);
    font-size: 14.5px;
    line-height: 1.6;
    white-space: nowrap;
  }
  .cited {
    text-decoration: underline;
    text-decoration-color: rgb(159 159 169 / 0.7);
    text-underline-offset: 3px;
  }
  .popover {
    position: absolute;
    z-index: 1;
    top: 67px;
    left: 20px;
    width: 470px;
    overflow: hidden;
    border: 1px solid rgb(250 250 250 / 0.15);
    border-radius: 12px;
    background: #18181b;
    color: var(--pd-fg);
    box-shadow:
      0 10px 15px -3px rgb(0 0 0 / 0.1),
      0 4px 6px -4px rgb(0 0 0 / 0.1);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 16px 0;
    font-size: 12px;
    line-height: 16px;
  }
  .head > span:first-child {
    flex-shrink: 0;
    color: var(--pd-muted-fg);
    font-weight: 500;
  }
  .head > span:last-child {
    min-width: 0;
    margin-left: auto;
    overflow: hidden;
    color: rgb(159 159 169 / 0.8);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sources {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 6px 10px;
  }
  .source {
    display: flex;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 9px;
  }
  .rail {
    display: flex;
    width: 20px;
    flex-shrink: 0;
    flex-direction: column;
    align-items: center;
  }
  .rail > span {
    width: 1px;
    flex: 1;
    margin: 6px 0 1px;
    background: rgb(159 159 169 / 0.35);
  }
  .body {
    display: block;
    flex: 1;
    min-width: 0;
  }
  .byline {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 20px;
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
  }
  .who {
    min-width: 0;
    overflow: hidden;
    color: rgb(250 250 250 / 0.75);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .byline > span:nth-child(2) {
    flex-shrink: 0;
  }
  .byline time {
    flex-shrink: 0;
    margin-left: auto;
    color: rgb(159 159 169 / 0.8);
    white-space: nowrap;
  }
  .quote {
    margin-top: 4px;
    color: var(--pd-muted-fg);
    font-size: 13px;
    line-height: 1.5;
  }
  .quote mark {
    background-color: var(--ft-shimmer-base, transparent);
    color: var(--pd-fg);
    font-weight: 500;
  }
  .expanded .document {
    position: relative;
    inset: auto;
  }
  .expanded .document p {
    white-space: normal;
  }
  .expanded .popover {
    position: relative;
    inset: auto;
    width: auto;
    max-width: 470px;
    margin-left: 192px;
  }
  @container (max-width: 520px) {
    .expanded .popover {
      max-width: none;
      margin-left: 0;
    }
  }
</style>
