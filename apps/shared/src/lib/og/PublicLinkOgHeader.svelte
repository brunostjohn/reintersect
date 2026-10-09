<script lang="ts">
  import type { PublicLinkOgHeader } from "./publicLinkTypes";
  import ConnectOgTile from "./ConnectOgTile.svelte";

  const TILE_SIZE = 40;

  interface Props {
    header: PublicLinkOgHeader;
  }

  const { header }: Props = $props();
</script>

<div style="display: flex; min-width: 0; align-items: center;">
  <ConnectOgTile tile={header.tile} size={TILE_SIZE} />
  <div
    style="display: block; min-width: 0; margin-left: 16px; font-size: 26px; font-weight: 500; line-height: 1.25; color: #a1a1aa; line-clamp: 1;"
  >
    {header.label}
  </div>
</div>
