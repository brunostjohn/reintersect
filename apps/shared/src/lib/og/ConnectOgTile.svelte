<script lang="ts">
  import type { ConnectCardTile } from "./connectTypes";
  import ConnectOgGlyph from "./ConnectOgGlyph.svelte";

  const RADIUS_RATIO = 0.2;

  const INITIAL_RATIO = 0.46;

  const BADGE_RATIO = 0.5;

  const BADGE_OVERHANG_RATIO = 0.3;

  const BADGE_GLYPH_RATIO = 0.52;

  const BADGE_BORDER = 3;

  interface Props {
    tile: ConnectCardTile;
    size: number;
  }

  const { tile, size }: Props = $props();

  const radius = $derived(Math.round(size * RADIUS_RATIO));
  const badge = $derived(Math.round(size * BADGE_RATIO));
  const badgeOffset = $derived(Math.round(badge * BADGE_OVERHANG_RATIO));
</script>

<div style="display: flex; position: relative; width: {size}px; height: {size}px; flex-shrink: 0;">
  {#if tile.logo === null}
    <div
      style="display: flex; width: {size}px; height: {size}px; align-items: center; justify-content: center; border-radius: {radius}px; background-color: {tile.color}; font-size: {Math.round(size * INITIAL_RATIO)}px; font-weight: 600; line-height: 1; color: #ffffff;"
    >
      {tile.initial}
    </div>
  {:else}
    <img
      src={tile.logo}
      alt=""
      width={size}
      height={size}
      style="width: {size}px; height: {size}px; border-radius: {radius}px; object-fit: cover;"
    >
  {/if}
  <div
    style="display: flex; position: absolute; left: 0; top: 0; width: {size}px; height: {size}px; border-radius: {radius}px; border: 1.5px solid rgba(255,255,255,0.1);"
  ></div>
  {#if tile.badge !== null}
    <div
      style="display: flex; position: absolute; left: {size - badge + badgeOffset}px; top: {size - badge + badgeOffset}px; width: {badge}px; height: {badge}px; align-items: center; justify-content: center; border-radius: {Math.round(badge * RADIUS_RATIO) + BADGE_BORDER}px; border: {BADGE_BORDER}px solid #09090b; background-color: #27272a;"
    >
      <ConnectOgGlyph
        glyph={tile.badge}
        size={Math.round(badge * BADGE_GLYPH_RATIO)}
        color="#fafafa"
      />
    </div>
  {/if}
</div>
