<script lang="ts">
  import type { FavouriteTarget } from "@reintersect/zero/mutations";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import FavouriteMenuItems from "./FavouriteMenuItems.svelte";
  import { provideFavouritesRowScope } from "./favouritesRowScope";

  interface Props {
    target: FavouriteTarget;
    inFavourites: boolean;
  }

  const { target, inFavourites }: Props = $props();

  if (untrack(() => inFavourites)) provideFavouritesRowScope();
</script>

<DropdownContextMenu.Root dropdownOpen={true}>
  <DropdownContextMenu.Area>
    <span>Target</span>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content preventScroll={false}>
    <FavouriteMenuItems {target} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
