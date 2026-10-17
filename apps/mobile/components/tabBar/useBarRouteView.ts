import type { TabBarItem } from "@/components/tabBar/types";
import { barRoutePath, isCircleFeedRoute, isCircleFeedView } from "@/components/tabBar/barTransit";
import { currentEntryId } from "@/components/tabBar/menuModel";
import { useTabBarReturnRoute } from "@/components/tabBar/TabBarProvider";
import { useRouteSelector } from "@/lib/routeSnapshot";

export interface BarRouteViewOptions {
  readonly items: ReadonlyArray<TabBarItem>;
  readonly focusedRoute: string | undefined;
}

export const useBarRouteView = ({ items, focusedRoute }: BarRouteViewOptions) => {
  const returning = useTabBarReturnRoute();
  const liveFeed = useRouteSelector(
    ({ segments, view }) =>
      segments.includes("circle") && segments.at(-1) === "[slug]" && isCircleFeedView(view),
  );
  const currentId = useRouteSelector(({ pathname }) =>
    currentEntryId({
      items,
      pathname: returning ? barRoutePath(returning) : pathname,
      focusedRoute,
    }),
  );

  return {
    returning,
    currentId,
    onCircleFeed: returning ? isCircleFeedRoute(returning) : liveFeed,
  };
};
