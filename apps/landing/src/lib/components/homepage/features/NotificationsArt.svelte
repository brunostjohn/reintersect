<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { LEO, PEOPLE, SAM, SOURCE_TITLE, TITLE } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class="scene" class:expanded>
  <span class="ft-hero ft-mosaic hero">
    {#each PEOPLE as person, index (person.id)}
      <span class="ft-pulse" style:--i={index}>
        <PersonAvatar {person} class="size-full rounded-none" />
      </span>
    {/each}
    <span class="ft-pulse" style:--i={3}
      ><Icon id="message-circle-reply" size={28} strokeWidth={1.8} /></span
    >
    <span class="ft-ping" style:--replay-delay="220ms"></span>
  </span>
  <div class="ft-fragment list">
    {#if expanded}
      <div class="head">
        <strong>Notifications</strong>
        <span class="filter"
          ><Icon id="bell" size={14} />Relevant activity<Icon id="chevron-down" size={14} /></span
        >
      </div>
    {/if}
    <div class="group"><span>Today</span><i></i></div>
    <div class="row">
      <span class="ft-mosaic mini">
        {#each PEOPLE as person (person.id)}
          <span><PersonAvatar {person} class="size-full rounded-none" /></span>
        {/each}
        <span><Icon id="message-circle-reply" size={12} /></span>
      </span>
      <div class="text">
        <p class="subject ft-shimmer" style:--replay-delay="360ms">{TITLE}</p>
        <p class="body">
          6 new replies · The checklist goes to three steps, and Leo is redoing the card.
        </p>
      </div>
      <Icon id="ellipsis" size={16} />
    </div>
    <div class="row read">
      <span class="avatar">
        <PersonAvatar person={SAM} class="size-10" />
        <span class="ft-badge"><Icon id="gavel" size={12} /></span>
      </span>
      <div class="text">
        <p class="subject">{SOURCE_TITLE}</p>
        <p class="body">{SAM.name} made a Decision: track every checklist step.</p>
      </div>
      <Icon id="ellipsis" size={16} />
    </div>
    <div class="row read">
      <span class="avatar">
        <PersonAvatar person={LEO} class="size-10" />
        <span class="ft-badge"><Icon id="message-circle-reply" size={12} /></span>
      </span>
      <div class="text">
        <p class="subject">Checklist card</p>
        <p class="body">{LEO.name} replied: the three-step card is up for a look.</p>
      </div>
      <Icon id="ellipsis" size={16} />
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
    align-items: start;
  }
  .hero {
    --tile-radius: 18px;
    top: 54px;
    left: 18px;
    width: 148px;
    border-radius: 18px;
  }
  .list {
    top: 24px;
    left: 108px;
    width: 720px;
    padding: 8px 16px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 0 16px;
  }
  .head strong {
    font-size: 18px;
    line-height: 28px;
  }
  .filter {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--pd-border);
    border-radius: 8px;
    font-size: 13px;
  }
  .group {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    font-weight: 600;
    line-height: 20px;
    text-transform: uppercase;
  }
  .group i {
    flex: 1;
    height: 1px;
    background: var(--pd-border);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0 -12px;
    padding: 12px;
    border-radius: 12px;
    color: var(--pd-muted-fg);
  }
  .row > :global(svg) {
    margin: 0 12px;
  }
  .read {
    opacity: 0.5;
  }
  .mini {
    width: 40px;
    flex-shrink: 0;
  }
  .avatar {
    position: relative;
    flex-shrink: 0;
  }
  .avatar .ft-badge {
    position: absolute;
    right: -4px;
    bottom: -4px;
    width: 24px;
    height: 24px;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .subject {
    overflow: hidden;
    color: var(--pd-fg);
    font-size: 16px;
    font-weight: 600;
    line-height: 24px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .body {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: 12px;
    line-height: 16px;
  }
  .expanded .hero {
    --tile-radius: 20px;
    position: relative;
    inset: auto;
    flex: 0 0 160px;
    margin-top: 84px;
    margin-right: -64px;
    border-radius: 20px;
  }
  .expanded .list {
    position: relative;
    inset: auto;
    width: auto;
    min-width: 0;
    flex: 1;
  }
  @container (max-width: 380px) {
    .scene:not(.expanded) .hero {
      --tile-radius: 14px;
      top: 56px;
      left: 12px;
      width: 128px;
      border-radius: 14px;
    }
    .scene:not(.expanded) .list {
      left: 84px;
    }
  }
  @container (max-width: 520px) {
    .expanded {
      flex-direction: column;
      align-items: start;
      gap: 14px;
    }
    .expanded .hero {
      --tile-radius: 16px;
      flex: 0 0 auto;
      width: 132px;
      margin-top: 0;
      margin-right: 0;
      border-radius: 16px;
    }
    .expanded .list {
      width: 100%;
      flex: none;
      padding: 8px 10px;
    }
    .expanded .row > :global(svg) {
      margin: 0 0 0 4px;
    }
    .expanded .head {
      flex-wrap: wrap;
      gap: 8px;
    }
  }
</style>
