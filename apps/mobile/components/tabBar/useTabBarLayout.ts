import type { TabBarItem } from "@/components/tabBar/types";
import type { TabBarLayout, TabEntryId } from "@/lib/tabBar/types";
import { useSyncExternalStore } from "react";
import { lookupItems } from "@/components/tabBar/menuModel";
import { useTabBarPinnedItems } from "@/components/tabBar/useTabBarPinnedItems";
import { useTabDestinations } from "@/components/tabBar/useTabDestinations";
import { auth } from "@/lib/auth";
import { isDestinationAvailable } from "@/lib/tabBar/destinations";
import { DEFAULT_TAB_BAR_LAYOUT, resolveTabBar, sameLayout } from "@/lib/tabBar/layout";
import {
  clearTabBarLayout,
  readTabBarLayout,
  subscribeTabBarLayout,
  tabBarLayoutStorageKey,
  writeTabBarLayout,
} from "@/lib/tabBar/storage";

const useStorageKey = () => {
  const { data } = auth.useSession();
  const userId = data?.user.id;
  const orgId = data?.session.activeOrganizationId;

  return userId && orgId ? tabBarLayoutStorageKey({ userId, orgId }) : null;
};

export const useTabBarLayout = () => {
  const key = useStorageKey();
  const stored = useSyncExternalStore(subscribeTabBarLayout, () =>
    key ? readTabBarLayout(key) : DEFAULT_TAB_BAR_LAYOUT,
  );
  const destinations = useTabDestinations();
  const pins = useTabBarPinnedItems();
  const resolved = resolveTabBar({
    stored,
    available: isDestinationAvailable,
    pinned: pins.items.map(({ id }) => id),
    pinsReady: pins.ready,
  });
  const itemsById = new Map<TabEntryId, TabBarItem>(
    [...Object.values(destinations), ...pins.items].map((item): [TabEntryId, TabBarItem] => [
      item.id,
      item,
    ]),
  );

  const save = (layout: TabBarLayout) => {
    if (key) writeTabBarLayout(key, layout);
  };

  const reset = () => {
    if (key) clearTabBarLayout(key);
  };

  return {
    resolved,
    itemsById,
    bar: resolved.bar,
    barItems: lookupItems(resolved.bar, itemsById),
    menuItems: lookupItems(resolved.menu, itemsById),
    save,
    reset,
    isDefault: sameLayout(stored, DEFAULT_TAB_BAR_LAYOUT),
  };
};

export type TabBarLayoutState = ReturnType<typeof useTabBarLayout>;
