<script lang="ts">
  import type { FavouriteTarget } from "@reintersect/zero/mutations";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Heart from "@lucide/svelte/icons/heart";
  import HeartOff from "@lucide/svelte/icons/heart-off";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { isFavouritesRowScope } from "./favouritesRowScope";
  import { useFavourites } from "./useFavourites.svelte";

  interface Props {
    target: FavouriteTarget;
  }

  const { target }: Props = $props();

  const favourites = useFavourites();
  const inFavourites = isFavouritesRowScope();

  const isFavourited = $derived(favourites.isFavourited(target));
</script>

<DropdownContextMenu.Item
  disabled={favourites.isTogglePending(target)}
  onSelect={() => favourites.toggle(target)}
>
  {#if isFavourited}
    <HeartOff class="mr-2 size-4" />
    <span>{m.sidebar_favourites_remove()}</span>
  {:else}
    <Heart class="mr-2 size-4" />
    <span>{m.sidebar_favourites_add()}</span>
  {/if}
</DropdownContextMenu.Item>

{#if inFavourites}
  <DropdownContextMenu.Item
    disabled={!favourites.canMove(target, "up")}
    onSelect={() => favourites.move(target, "up")}
  >
    <ArrowUp class="mr-2 size-4" />
    <span>{m.sidebar_favourites_move_up()}</span>
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item
    disabled={!favourites.canMove(target, "down")}
    onSelect={() => favourites.move(target, "down")}
  >
    <ArrowDown class="mr-2 size-4" />
    <span>{m.sidebar_favourites_move_down()}</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Separator />
