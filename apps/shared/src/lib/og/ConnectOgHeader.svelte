<script lang="ts">
  import type { ConnectCardHeader } from "./connectTypes";
  import ConnectOgTile from "./ConnectOgTile.svelte";

  const PAIR_TILE_SIZE = 60;

  const LABELLED_TILE_SIZE = 44;

  const LINK_DOT_SIZE = 7;

  const LINK_DOT_COLORS = ["#52525b", "#9068f7", "#52525b"];

  interface Props {
    header: ConnectCardHeader;
  }

  const { header }: Props = $props();

  const tileSize = $derived(header.label === null ? PAIR_TILE_SIZE : LABELLED_TILE_SIZE);
</script>

<div style="display: flex; align-items: center;">
  {#each header.tiles as tile, index (tile.key)}
    {#if index > 0}
      <div style="display: flex; align-items: center; margin: 0 16px;">
        {#each LINK_DOT_COLORS as color, dot (dot)}
          <div
            style="display: flex; width: {LINK_DOT_SIZE}px; height: {LINK_DOT_SIZE}px; margin: 0 3px; border-radius: 9999px; background-color: {color};"
          ></div>
        {/each}
      </div>
    {/if}
    <ConnectOgTile {tile} size={tileSize} />
  {/each}
  {#if header.label !== null}
    <div
      style="display: block; min-width: 0; margin-left: 16px; font-size: 24px; font-weight: 500; line-height: 1.25; color: #a1a1aa; line-clamp: 1;"
    >
      {header.label}
    </div>
  {/if}
</div>
