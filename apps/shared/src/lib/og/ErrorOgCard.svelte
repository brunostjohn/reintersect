<script lang="ts">
  import type { ErrorCard } from "./types";
  import {
    MARK_DOT_RADIUS,
    MARK_DOTS,
    MARK_HEIGHT,
    MARK_RING_WIDTH,
    MARK_VIEW_BOX,
    MARK_WIDTH,
  } from "$lib/markDots";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkUnavailableOgCard from "./PublicLinkUnavailableOgCard.svelte";

  const MARK_CARD_HEIGHT = 300;

  const MARK_CARD_WIDTH = Math.round((MARK_CARD_HEIGHT * MARK_WIDTH) / MARK_HEIGHT);

  interface Props {
    card: ErrorCard;
  }

  const { card }: Props = $props();

  const ringColor = $derived(card.writtenDots === 0 ? "#71717a" : "#3f3f46");
</script>

{#if card.id === "linkUnavailable"}
  <PublicLinkUnavailableOgCard {card} />
{:else}
  <div
    style="display: flex; flex-direction: column; width: 1200px; height: 630px; padding: 64px 72px; background-color: #09090b; color: #fafafa; font-family: Geist;"
  >
    <div style="display: flex; flex-grow: 1; align-items: center; padding-bottom: 40px;">
      <div
        style="display: flex; flex-direction: column; flex-grow: 1; flex-basis: 0; padding-right: 72px;"
      >
        <div
          style="display: block; font-size: 64px; font-weight: 600; line-height: 1.06; letter-spacing: -2px; line-clamp: 3;"
        >
          {card.title}
        </div>
        {#if card.detail !== null}
          <div
            style="display: block; margin-top: 28px; font-size: 30px; font-weight: 400; line-height: 1.35; color: #a1a1aa; line-clamp: 2;"
          >
            {card.detail}
          </div>
        {/if}
      </div>
      <svg
        width={MARK_CARD_WIDTH}
        height={MARK_CARD_HEIGHT}
        viewBox={MARK_VIEW_BOX}
        aria-hidden="true"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {#each MARK_DOTS as dot, index (dot.key)}
          {#if index < card.writtenDots}
            <circle cx={dot.x} cy={dot.y} r={MARK_DOT_RADIUS} fill="#9068f7" />
          {:else}
            <circle
              cx={dot.x}
              cy={dot.y}
              r={MARK_DOT_RADIUS - MARK_RING_WIDTH / 2}
              fill="none"
              stroke={ringColor}
              stroke-width={MARK_RING_WIDTH}
            />
          {/if}
        {/each}
      </svg>
    </div>
    <div
      style="display: flex; align-items: center; padding-top: 24px; border-top: 1px solid #27272a;"
    >
      <OgWordmark height={30} />
    </div>
  </div>
{/if}
