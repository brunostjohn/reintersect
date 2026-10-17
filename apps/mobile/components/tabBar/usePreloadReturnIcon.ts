import type { TabBarItem } from "@/components/tabBar/types";
import type { BarTabRoute } from "@/lib/tabBar/destinations";
import type { TabEntryId } from "@/lib/tabBar/types";
import { useImage } from "expo-image";
import { useEffect } from "react";
import { useSetReturnIcon } from "@/components/tabBar/TabBarProvider";
import { BAR_TAB_DESTINATIONS } from "@/components/tabBar/useTabDestinations";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

export const usePreloadReturnIcon = (
  itemsById: ReadonlyMap<TabEntryId, TabBarItem>,
  lastTab: BarTabRoute,
) => {
  const nativeIcon = itemsById.get(BAR_TAB_DESTINATIONS[lastTab])?.nativeIcon ?? "house";
  const icon = useImage(NATIVE_ICONS[nativeIcon]);
  const setReturnIcon = useSetReturnIcon();

  useEffect(() => {
    setReturnIcon?.(icon);
  }, [icon, setReturnIcon]);
};
