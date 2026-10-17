import type { TabDestinationKey, TabRouteName } from "@/lib/tabBar/types";

export const TAB_MENU_ROUTES = {
  allCircles: "/circles-all",
  allPeople: "/people-all",
  drafts: "/drafts",
  settings: "/settings",
} as const;

export type TabMenuRouteKey = keyof typeof TAB_MENU_ROUTES;

export const TAB_MENU_ROUTE_READY: Record<TabMenuRouteKey, boolean> = {
  allCircles: true,
  allPeople: true,
  drafts: true,
  settings: true,
};

export const TAB_ROUTES = {
  home: "(home)",
  inbox: "(inbox)",
  agents: "(agents)",
} as const satisfies Record<string, TabRouteName>;

export type BarTabRoute = (typeof TAB_ROUTES)[keyof typeof TAB_ROUTES];

export const SEARCH_TAB_ROUTE: TabRouteName = "(search)";

const BADGE_CAP = 99;

export const formatTabBadge = (count: number) => {
  if (count <= 0) return undefined;
  return count > BADGE_CAP ? `${BADGE_CAP}+` : String(count);
};

export const isMenuRouteKey = (key: TabDestinationKey): key is TabMenuRouteKey =>
  key in TAB_MENU_ROUTES;

export const isDestinationAvailable = (key: TabDestinationKey) =>
  isMenuRouteKey(key) ? TAB_MENU_ROUTE_READY[key] : true;

export const pathMatches = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);
