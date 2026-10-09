<script lang="ts">
  import type { ErrorCard } from "./types";
  import Link2Off from "@lucide/svelte/icons/link-2-off";
  import { OG_IMAGE_HEIGHT } from "$lib/constants";
  import {
    MARK_DOT_RADIUS,
    MARK_DOTS,
    MARK_HEIGHT,
    MARK_RING_WIDTH,
    MARK_VIEW_BOX,
    MARK_WIDTH,
  } from "$lib/markDots";
  import OgWordmark from "./OgWordmark.svelte";

  const MARK_CARD_HEIGHT = 300;

  const MARK_CARD_WIDTH = Math.round((MARK_CARD_HEIGHT * MARK_WIDTH) / MARK_HEIGHT);

  const QUIET = "#71717a";

  const RING = "#27272a";

  interface Props {
    card: ErrorCard;
  }

  const { card }: Props = $props();
</script>

<div
  style="display: flex; position: relative; flex-direction: column; width: 1200px; height: 630px; padding: 56px 72px; background-color: #09090b; color: #e4e4e7; font-family: Geist;"
>
  <div
    style="display: flex; width: 56px; height: 56px; align-items: center; justify-content: center; border-radius: 14px; border: 2px solid {RING};"
  >
    <Link2Off size={28} color={QUIET} strokeWidth={2} />
  </div>
  <div style="display: flex; flex-grow: 1; align-items: center;">
    <div style="display: flex; width: 720px; flex-direction: column;">
      <div
        style="display: block; font-size: 60px; font-weight: 600; line-height: 1.06; letter-spacing: -1.8px; text-wrap: balance; line-clamp: 2;"
      >
        {card.title}
      </div>
      {#if card.detail !== null}
        <div
          style="display: block; margin-top: 24px; font-size: 28px; font-weight: 400; line-height: 1.35; color: {QUIET}; line-clamp: 2;"
        >
          {card.detail}
        </div>
      {/if}
    </div>
  </div>
  <div style="display: flex; justify-content: flex-end; color: {QUIET};">
    <OgWordmark height={30} />
  </div>
  <svg
    width={MARK_CARD_WIDTH}
    height={MARK_CARD_HEIGHT}
    viewBox={MARK_VIEW_BOX}
    aria-hidden="true"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style="position: absolute; right: 96px; top: {(OG_IMAGE_HEIGHT - MARK_CARD_HEIGHT) / 2}px;"
  >
    {#each MARK_DOTS as dot (dot.key)}
      <circle
        cx={dot.x}
        cy={dot.y}
        r={MARK_DOT_RADIUS - MARK_RING_WIDTH / 2}
        fill="none"
        stroke={RING}
        stroke-width={MARK_RING_WIDTH}
      />
    {/each}
  </svg>
</div>
