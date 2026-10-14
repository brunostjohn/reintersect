<script lang="ts">
  import type { FileItem } from "./filesModel";
  import ChatAlbumTile from "$lib/components/circleChat/tray/ChatAlbumTile.svelte";
  import { MEDIA_GAP_PX } from "./filesRows";

  interface MediaTile {
    readonly item: FileItem;
    readonly width: number;
  }

  interface Props {
    tiles: ReadonlyArray<MediaTile>;
    height: number;
    complete: boolean;
  }

  const { tiles, height, complete }: Props = $props();
</script>

<div class="flex min-w-0" style:gap="{MEDIA_GAP_PX}px" style:height="{height}px" data-media-row="">
  {#each tiles as tile (tile.item.id)}
    <div
      class="relative min-w-0 overflow-hidden rounded-md bg-muted/45 outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
      style:flex={complete ? `${tile.width} 1 0px` : `0 0 ${tile.width}px`}
      data-media-tile={tile.item.id}
    >
      <ChatAlbumTile view={tile.item.view} class="size-full" />
    </div>
  {/each}
</div>
