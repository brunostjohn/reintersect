import type { TabBarItem } from "@/components/tabBar/types";
import type { BarTabRoute } from "@/lib/tabBar/destinations";
import type { TabEntryId } from "@/lib/tabBar/types";
import { usePreloadReturnIcon } from "@/components/tabBar/usePreloadReturnIcon";

interface ReturnIconPreloadProps {
  readonly itemsById: ReadonlyMap<TabEntryId, TabBarItem>;
  readonly lastTab: BarTabRoute;
}

export const ReturnIconPreload = ({ itemsById, lastTab }: ReturnIconPreloadProps) => {
  usePreloadReturnIcon(itemsById, lastTab);

  return null;
};
