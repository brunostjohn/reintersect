import type { FavouriteTarget } from "@reintersect/zero/mutations";
import type { NativeMenuItem } from "@/components/native/types";
import type { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { m } from "@reintersect/copy/messages";

export type Favourites = ReturnType<typeof useFavouriteActions>;

export interface FavouritePlacement {
  id: string;
  index: number;
  count: number;
}

export const menuSection = (items: ReadonlyArray<NativeMenuItem>): NativeMenuItem[] =>
  items.length === 0 ? [] : [{ inline: true, label: "", submenu: items }];

interface FavouriteSectionOptions {
  favourites: Favourites;
  target: FavouriteTarget;
  placement?: FavouritePlacement;
}

export const favouriteSection = ({ favourites, target, placement }: FavouriteSectionOptions) => {
  if (!favourites.ready) return [];
  const saved = favourites.rowFor(target) !== undefined;
  const toggle: NativeMenuItem = {
    icon: saved ? "heart-off" : "heart",
    label: saved ? m.mobile_home_favourites_remove() : m.sidebar_favourites_add(),
    onPress: () => favourites.toggle(target),
  };
  if (!placement || placement.count < 2) return menuSection([toggle]);
  return menuSection([
    toggle,
    {
      disabled: placement.index === 0,
      icon: "arrow-up",
      label: m.sidebar_favourites_move_up(),
      onPress: () => favourites.move(placement.id, "up"),
    },
    {
      disabled: placement.index >= placement.count - 1,
      icon: "arrow-down",
      label: m.sidebar_favourites_move_down(),
      onPress: () => favourites.move(placement.id, "down"),
    },
  ]);
};
