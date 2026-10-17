import type { ImageRef } from "expo-image";
import type {
  BarLevel,
  BarRoute,
  BarStacks,
  BarTransit,
  StackRoute,
  StackSnapshot,
} from "@/components/tabBar/barTransit";
import type { TabsHandle } from "@/components/tabBar/types";
import type { BarTabRoute } from "@/lib/tabBar/destinations";
import {
  BAR_CANCEL_HOLD_MS,
  createBarMotion,
  leaveBar,
  returnBar,
} from "@/components/tabBar/barMotion";
import {
  appearTransit,
  cancelTransit,
  focusTransit,
  NO_STACKS,
  popTransit,
  refreshTransit,
  stacksParked,
  stacksReturnRoute,
} from "@/components/tabBar/barTransit";
import { TAB_ROUTES } from "@/lib/tabBar/destinations";

export interface HiddenChange {
  readonly routeKey: string;
  readonly hidden: boolean;
}

export interface BarEdgeState {
  readonly accessory: boolean;
  readonly hidden: boolean;
}

export interface TabBarState {
  readonly hiddenBy: ReadonlySet<string>;
  readonly stacks: BarStacks;
  readonly tabsHandle: TabsHandle | undefined;
  readonly edge: BarEdgeState;
  readonly accessorySuppressed: boolean;
  readonly parked: boolean;
  readonly parkSession: number;
  readonly returning: BarRoute | undefined;
  readonly lastTab: BarTabRoute;
  readonly returnIcon: ImageRef | null;
}

interface RoutePatch {
  readonly hiddenBy?: ReadonlySet<string>;
  readonly stacks?: BarStacks;
}

const NOBODY: ReadonlySet<string> = new Set();

const BAR_TABS: ReadonlyArray<BarTabRoute> = Object.values(TAB_ROUTES);

const reduceHidden = (current: ReadonlySet<string>, { routeKey, hidden }: HiddenChange) => {
  if (current.has(routeKey) === hidden) return current;
  return hidden
    ? new Set([...current, routeKey])
    : new Set([...current].filter((key) => key !== routeKey));
};

const keepRoute = (next: BarRoute | undefined, previous: BarRoute | undefined) =>
  next?.key === previous?.key && next?.view === previous?.view ? previous : next;

export class TabBarStore {
  readonly motion = createBarMotion();
  #state: TabBarState = {
    hiddenBy: NOBODY,
    stacks: NO_STACKS,
    tabsHandle: undefined,
    edge: { accessory: false, hidden: false },
    accessorySuppressed: false,
    parked: false,
    parkSession: 0,
    returning: undefined,
    lastTab: TAB_ROUTES.home,
    returnIcon: null,
  };
  #listeners = new Set<() => void>();
  #cancelTimer: ReturnType<typeof setTimeout> | undefined;

  read = () => this.#state;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  setHidden = (change: HiddenChange) => {
    const hiddenBy = reduceHidden(this.#state.hiddenBy, change);
    if (hiddenBy !== this.#state.hiddenBy) this.#route({ hiddenBy });
  };

  focus = (level: BarLevel, route: StackRoute, stack: StackSnapshot) =>
    this.#move(level, focusTransit(route, stack));

  appear = (level: BarLevel, route: StackRoute) =>
    this.#move(level, appearTransit(this.#state.stacks[level], route));

  pop = (level: BarLevel, route: StackRoute, stack: StackSnapshot) =>
    this.#move(level, popTransit(this.#state.stacks[level], route, stack));

  refresh = (level: BarLevel, route: StackRoute) => {
    const { stacks } = this.#state;
    const transit = refreshTransit(stacks[level], route);

    if (transit !== stacks[level]) this.#route({ stacks: { ...stacks, [level]: transit } });
  };

  cancel = (level: BarLevel, key: string) => {
    this.#stopCancel();
    this.#cancelTimer = setTimeout(() => {
      this.#cancelTimer = undefined;
      this.#move(level, cancelTransit(this.#state.stacks[level], key));
    }, BAR_CANCEL_HOLD_MS);
  };

  setTabsHandle = (handle: TabsHandle) => {
    const previous = this.#state.tabsHandle;
    const same =
      previous?.navigation === handle.navigation &&
      previous.tabsKey === handle.tabsKey &&
      previous.focusedRoute === handle.focusedRoute;
    if (same) return;
    const lastTab = BAR_TABS.find((route) => route === handle.focusedRoute) ?? this.#state.lastTab;
    this.#publish({ ...this.#state, tabsHandle: handle, lastTab });
  };

  setEdge = (edge: BarEdgeState) => {
    const previous = this.#state.edge;
    if (previous.accessory !== edge.accessory || previous.hidden !== edge.hidden) {
      this.#publish({ ...this.#state, edge });
    }
  };

  setAccessorySuppressed = (accessorySuppressed: boolean) => {
    if (accessorySuppressed !== this.#state.accessorySuppressed) {
      this.#publish({ ...this.#state, accessorySuppressed });
    }
  };

  setReturnIcon = (returnIcon: ImageRef | null) => {
    if (returnIcon !== this.#state.returnIcon) this.#publish({ ...this.#state, returnIcon });
  };

  #stopCancel() {
    if (this.#cancelTimer !== undefined) clearTimeout(this.#cancelTimer);
    this.#cancelTimer = undefined;
  }

  #move(level: BarLevel, transit: BarTransit) {
    this.#stopCancel();
    const { stacks } = this.#state;
    if (transit !== stacks[level]) this.#route({ stacks: { ...stacks, [level]: transit } });
  }

  #route(patch: RoutePatch) {
    const previous = this.#state;
    const hiddenBy = patch.hiddenBy ?? previous.hiddenBy;
    const stacks = patch.stacks ?? previous.stacks;
    const parked = stacksParked(stacks, hiddenBy);
    const leaving = parked && !previous.parked;

    if (leaving) leaveBar(this.motion);
    if (!parked && previous.parked) returnBar(this.motion);

    this.#publish({
      ...previous,
      hiddenBy,
      stacks,
      parked,
      parkSession: leaving ? previous.parkSession + 1 : previous.parkSession,
      returning: keepRoute(stacksReturnRoute(stacks, hiddenBy), previous.returning),
    });
  }

  #publish(state: TabBarState) {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }
}
