import type { ReactNode } from "react";
import type { BarLevel, StackRoute, StackSnapshot } from "@/components/tabBar/barTransit";
import type { BarEdgeState, TabBarState } from "@/components/tabBar/tabBarStore";
import type { TabsHandle } from "@/components/tabBar/types";
import { NavigationContext, NavigationRouteContext } from "expo-router/react-navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BAR_GLASS_RESTORE_MS, createBarMotion } from "@/components/tabBar/barMotion";
import { barRouteOf, isCircleFeedRoute, withoutRoutes } from "@/components/tabBar/barTransit";
import { SearchChromeProvider } from "@/components/tabBar/SearchChrome";
import { TabBarStore } from "@/components/tabBar/tabBarStore";
import { TAB_ROUTES } from "@/lib/tabBar/destinations";
import { tabBarClearance } from "@/lib/tabBar/geometry";

const TabBarContext = createContext<TabBarStore | null>(null);

const NO_SUBSCRIPTION = () => () => undefined;

const useTabBarSlice = <T,>(select: (state: TabBarState) => T, fallback: T) => {
  const store = useContext(TabBarContext);

  return useSyncExternalStore(store?.subscribe ?? NO_SUBSCRIPTION, () =>
    store ? select(store.read()) : fallback,
  );
};

export const TabBarProvider = ({ children }: { children: ReactNode }) => {
  const [store] = useState(() => new TabBarStore());

  return (
    <TabBarContext.Provider value={store}>
      <SearchChromeProvider>{children}</SearchChromeProvider>
    </TabBarContext.Provider>
  );
};

export const useTabBarParked = () => useTabBarSlice(({ parked }) => parked, false);

export const useTabBarReturnRoute = () => useTabBarSlice(({ returning }) => returning, undefined);

export const useTabBarLeaving = () => {
  const parked = useTabBarParked();
  const session = useTabBarSlice(({ parkSession }) => parkSession, 0);
  const [settled, setSettled] = useState(session);

  useEffect(() => {
    if (!parked) return;
    const timer = setTimeout(() => setSettled(session), BAR_GLASS_RESTORE_MS);

    return () => clearTimeout(timer);
  }, [parked, session]);

  return parked && settled !== session;
};

export const useTabBarMotion = () => {
  const store = useContext(TabBarContext);
  const [fallback] = useState(createBarMotion);

  return store?.motion ?? fallback;
};

interface StackListenerNavigation {
  readonly getState: () => StackSnapshot;
  readonly isFocused: () => boolean;
  readonly getParent: () => { readonly isFocused: () => boolean } | undefined;
}

interface StackListenerProps {
  readonly route: StackRoute;
  readonly navigation: StackListenerNavigation;
}

interface TransitionStartEvent {
  readonly data: { readonly closing: boolean };
}

const NO_SKIPPED_ROUTES: ReadonlySet<string> = new Set();

export const useStackBarListeners = (
  level: BarLevel,
  skipped: ReadonlySet<string> = NO_SKIPPED_ROUTES,
) => {
  const store = useContext(TabBarContext);

  return useCallback(
    ({ route, navigation }: StackListenerProps) => {
      if (store === null || skipped.has(route.name)) return {};
      const stack = () => withoutRoutes(navigation.getState(), skipped);

      return {
        focus: () => store.focus(level, route, stack()),
        transitionStart: ({ data }: TransitionStartEvent) => {
          if (!data.closing && navigation.getParent()?.isFocused() !== false) {
            store.appear(level, route);
          }
          if (data.closing && navigation.isFocused()) store.pop(level, route, stack());
        },
        gestureCancel: () => store.cancel(level, route.key),
        state: () => store.refresh(level, route),
      };
    },
    [store, level, skipped],
  );
};

interface BarScreenLayoutArgs {
  readonly route: StackRoute;
  readonly navigation: Pick<StackListenerNavigation, "getState">;
  readonly children: ReactNode;
}

interface BarScreenProps extends BarScreenLayoutArgs {
  readonly level: BarLevel;
  readonly tracked: boolean;
}

const BarScreen = ({ level, route, navigation, tracked, children }: BarScreenProps) => {
  const store = useContext(TabBarContext);
  const { key, name } = route;

  useLayoutEffect(() => {
    const { routes, index } = navigation.getState();
    if (tracked && routes[index]?.key === key) store?.appear(level, { key, name });
  }, [store, level, key, name, tracked, navigation]);

  return children;
};

export const useStackBarLayout = (
  level: BarLevel,
  skipped: ReadonlySet<string> = NO_SKIPPED_ROUTES,
) =>
  useCallback(
    ({ route, navigation, children }: BarScreenLayoutArgs) => (
      <BarScreen
        level={level}
        route={route}
        navigation={navigation}
        tracked={!skipped.has(route.name)}
      >
        {children}
      </BarScreen>
    ),
    [level, skipped],
  );

export const usePublishTabsHandle = (handle: TabsHandle) => {
  const store = useContext(TabBarContext);
  const { navigation, tabsKey, focusedRoute } = handle;

  useLayoutEffect(() => {
    store?.setTabsHandle({ navigation, tabsKey, focusedRoute });
  }, [store, navigation, tabsKey, focusedRoute]);
};

export const useTabsHandle = () => useTabBarSlice(({ tabsHandle }) => tabsHandle, undefined);

export const usePublishBarEdge = ({ accessory, hidden }: BarEdgeState) => {
  const store = useContext(TabBarContext);

  useLayoutEffect(() => {
    store?.setEdge({ accessory, hidden });
  }, [store, accessory, hidden]);
};

export const useBarEdgeAccessory = () => useTabBarSlice(({ edge }) => edge.accessory, false);

export const useBarEdgeHidden = () => useTabBarSlice(({ edge }) => edge.hidden, false);

export const usePublishAccessorySuppressed = (suppressed: boolean) => {
  const store = useContext(TabBarContext);

  useLayoutEffect(() => {
    store?.setAccessorySuppressed(suppressed);
  }, [store, suppressed]);
};

export const useBarAccessorySuppressed = () =>
  useTabBarSlice(({ accessorySuppressed }) => accessorySuppressed, false);

export const useHideTabBar = (hidden = true) => {
  const setHidden = useContext(TabBarContext)?.setHidden;
  const routeKey = useContext(NavigationRouteContext)?.key;

  useLayoutEffect(() => {
    if (!(hidden && routeKey && setHidden)) return;
    setHidden({ routeKey, hidden: true });
    return () => setHidden({ routeKey, hidden: false });
  }, [hidden, routeKey, setHidden]);
};

const TAB_NAVIGATOR = "tab";

export const useTabBarInset = () => {
  const route = useContext(NavigationRouteContext);
  const navigation = useContext(NavigationContext);
  const { bottom } = useSafeAreaInsets();
  const hidden = useTabBarSlice(
    ({ hiddenBy }) => route === undefined || hiddenBy.has(route.key),
    true,
  );
  const inTabStack = navigation?.getParent()?.getState()?.type === TAB_NAVIGATOR;

  if (route === undefined || hidden || !inTabStack) return 0;
  return tabBarClearance({ safeBottom: bottom, accessory: isCircleFeedRoute(barRouteOf(route)) });
};

export const useLastTab = () => useTabBarSlice(({ lastTab }) => lastTab, TAB_ROUTES.home);

export const useReturnIcon = () => useTabBarSlice(({ returnIcon }) => returnIcon, null);

export const useSetReturnIcon = () => useContext(TabBarContext)?.setReturnIcon;
