<script lang="ts">
  import type { RecapCard } from "./types";
  import { OG_IMAGE_HEIGHT } from "$lib/constants";
  import { MARK_DOT_RADIUS, MARK_HEIGHT } from "$lib/markDots";
  import OgFace from "./OgFace.svelte";
  import OgWordmark from "./OgWordmark.svelte";

  const MARK_SCALE = 5;

  const MARK_LEFT = 616;

  const MARK_TOP = (OG_IMAGE_HEIGHT - MARK_HEIGHT * MARK_SCALE) / 2;

  const DOT_SIZE = MARK_DOT_RADIUS * 2 * MARK_SCALE;

  const RING_WIDTH = 4;

  const LOGO_SIZE = 44;

  interface Props {
    card: RecapCard;
  }

  const { card }: Props = $props();

  const dots = $derived(
    card.dots.map((dot) => ({
      ...dot,
      left: MARK_LEFT + (dot.x - MARK_DOT_RADIUS) * MARK_SCALE,
      top: MARK_TOP + (dot.y - MARK_DOT_RADIUS) * MARK_SCALE,
    })),
  );
</script>

<div
  style="display: flex; position: relative; width: 1200px; height: 630px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  {#each dots as dot (dot.key)}
    <div
      style="display: flex; position: absolute; left: {dot.left}px; top: {dot.top}px; width: {DOT_SIZE}px; height: {DOT_SIZE}px;"
    >
      {#if dot.face === null}
        <div
          style="display: flex; width: {DOT_SIZE}px; height: {DOT_SIZE}px; border-radius: 9999px; border: {RING_WIDTH}px solid #3f3f46;"
        ></div>
      {:else}
        <OgFace face={dot.face} size={DOT_SIZE} accent={dot.accent} />
      {/if}
    </div>
  {/each}
  <div
    style="display: flex; position: absolute; left: 72px; top: 64px; width: 500px; height: 510px; flex-direction: column;"
  >
    <div style="display: flex; align-items: center;">
      {#if card.workspace.logo === null}
        <div
          style="display: flex; width: {LOGO_SIZE}px; height: {LOGO_SIZE}px; flex-shrink: 0; align-items: center; justify-content: center; border-radius: 10px; background-color: {card.workspace.color}; font-size: 22px; font-weight: 600; color: #ffffff;"
        >
          {card.workspace.initial}
        </div>
      {:else}
        <img
          src={card.workspace.logo}
          alt=""
          width={LOGO_SIZE}
          height={LOGO_SIZE}
          style="width: {LOGO_SIZE}px; height: {LOGO_SIZE}px; flex-shrink: 0; border-radius: 10px; object-fit: cover;"
        >
      {/if}
      <div
        style="display: block; min-width: 0; margin-left: 16px; font-size: 24px; font-weight: 500; line-height: 1.25; color: #a1a1aa; line-clamp: 1;"
      >
        {card.workspaceName}
      </div>
    </div>
    <div style="display: flex; flex-grow: 1; flex-direction: column; justify-content: center;">
      <div
        style="display: block; font-size: 60px; font-weight: 600; line-height: 1.05; letter-spacing: -1.8px; line-clamp: 3;"
      >
        {card.title}
      </div>
      {#if card.headline !== null}
        <div
          style="display: block; margin-top: 24px; font-size: 26px; font-weight: 400; line-height: 1.35; color: #a1a1aa; line-clamp: 2;"
        >
          {card.headline}
        </div>
      {/if}
    </div>
    <div style="display: flex; align-items: center; justify-content: space-between;">
      <OgWordmark height={28} />
      {#if card.facts !== null}
        <div style="display: flex; font-size: 22px; font-weight: 500; color: #a1a1aa;">
          {card.facts}
        </div>
      {/if}
    </div>
  </div>
</div>
