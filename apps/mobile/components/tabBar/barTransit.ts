import { Predicate } from "effect";

export interface BarRoute {
  readonly key: string;
  readonly name: string;
  readonly slug: string | undefined;
  readonly view: string | undefined;
}

export interface BarPop {
  readonly key: string;
  readonly below: BarRoute;
}

export interface BarTransit {
  readonly focused: BarRoute | undefined;
  readonly below: BarRoute | undefined;
  readonly appearing: BarRoute | undefined;
  readonly popping: BarPop | undefined;
}

export interface StackRoute {
  readonly key: string;
  readonly name: string;
  readonly params?: object | undefined;
}

export interface StackSnapshot {
  readonly index: number;
  readonly routes: ReadonlyArray<StackRoute>;
}

export const NO_TRANSIT: BarTransit = {
  focused: undefined,
  below: undefined,
  appearing: undefined,
  popping: undefined,
};

export const barRouteOf = ({ key, name, params }: StackRoute): BarRoute => ({
  key,
  name,
  slug:
    Predicate.hasProperty(params, "slug") && Predicate.isString(params.slug)
      ? params.slug
      : undefined,
  view:
    Predicate.hasProperty(params, "view") && Predicate.isString(params.view)
      ? params.view
      : undefined,
});

const CIRCLE_FEED_ROUTE = "circle/[slug]/index";

export const isCircleFeedView = (view: string | undefined) => view === undefined || view === "chat";

export const isCircleFeedRoute = ({ name, view }: Pick<BarRoute, "name" | "view">) =>
  name === CIRCLE_FEED_ROUTE && isCircleFeedView(view);

const routeBelow = (stack: StackSnapshot, key: string) => {
  const index = stack.routes.findIndex((route) => route.key === key);
  const below = index > 0 ? stack.routes[index - 1] : undefined;

  return below === undefined ? undefined : barRouteOf(below);
};

export const focusTransit = (route: StackRoute, stack: StackSnapshot): BarTransit => ({
  focused: barRouteOf(route),
  below: routeBelow(stack, route.key),
  appearing: undefined,
  popping: undefined,
});

const refreshedRoute = (current: BarRoute | undefined, next: BarRoute) =>
  current?.key === next.key && current.view !== next.view ? next : current;

export const refreshTransit = (transit: BarTransit, route: StackRoute): BarTransit => {
  const next = barRouteOf(route);
  const focused = refreshedRoute(transit.focused, next);
  const appearing = refreshedRoute(transit.appearing, next);

  return focused === transit.focused && appearing === transit.appearing
    ? transit
    : { ...transit, focused, appearing };
};

export const appearTransit = (transit: BarTransit, route: StackRoute): BarTransit => ({
  ...transit,
  appearing: barRouteOf(route),
});

export const popTransit = (transit: BarTransit, route: StackRoute, stack: StackSnapshot) => {
  const top = stack.routes[stack.index];
  const below = routeBelow(stack, route.key);
  if (top?.key !== route.key || below === undefined) return transit;

  return { ...transit, popping: { key: route.key, below } };
};

export const cancelTransit = (transit: BarTransit, key: string): BarTransit =>
  transit.popping?.key === key ? { ...transit, appearing: undefined, popping: undefined } : transit;

export const effectiveRoute = ({ focused, appearing, popping }: BarTransit) =>
  popping?.below ?? appearing ?? focused;

export const isParked = (transit: BarTransit, hiddenBy: ReadonlySet<string>) => {
  const route = effectiveRoute(transit);

  return route !== undefined && hiddenBy.has(route.key);
};

export const returnRoute = (transit: BarTransit, hiddenBy: ReadonlySet<string>) => {
  if (transit.popping) return transit.popping.below;
  if (transit.appearing && transit.appearing.key !== transit.focused?.key) return transit.appearing;
  if (isParked(transit, hiddenBy)) return transit.below;

  return undefined;
};

export const TABS_ROUTE = "(tabs)";

export type BarLevel = "app" | "tabs";

export interface BarStacks {
  readonly app: BarTransit;
  readonly tabs: BarTransit;
}

export const NO_STACKS: BarStacks = { app: NO_TRANSIT, tabs: NO_TRANSIT };

const coversTabs = (app: BarTransit) => {
  const owner = effectiveRoute(app);

  return owner !== undefined && owner.name !== TABS_ROUTE;
};

const returningToTabs = ({ popping, appearing, focused }: BarTransit) =>
  popping !== undefined || (appearing !== undefined && appearing.key !== focused?.key);

export const stacksParked = ({ app, tabs }: BarStacks, hiddenBy: ReadonlySet<string>) =>
  coversTabs(app) || isParked(tabs, hiddenBy);

export const stacksReturnRoute = ({ app, tabs }: BarStacks, hiddenBy: ReadonlySet<string>) => {
  const tabsReturn = returnRoute(tabs, hiddenBy);
  if (coversTabs(app) || returningToTabs(app)) return tabsReturn ?? effectiveRoute(tabs);

  return tabsReturn;
};

export const withoutRoutes = (stack: StackSnapshot, names: ReadonlySet<string>) => {
  const kept = (route: StackRoute) => !names.has(route.name);
  const routes = stack.routes.filter(kept);
  const top = stack.routes
    .slice(0, stack.index + 1)
    .filter(kept)
    .at(-1);

  return { index: top === undefined ? -1 : routes.indexOf(top), routes };
};

export const barRoutePath = (route: BarRoute) =>
  route.slug === undefined ? "" : `/circle/${route.slug}`;
