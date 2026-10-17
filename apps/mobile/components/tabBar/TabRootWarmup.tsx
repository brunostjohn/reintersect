import type { BottomTabBarProps } from "expo-router/js-tabs";
import type { PrefetchJob } from "@/lib/prefetch/types";
import type { TabRouteName } from "@/lib/tabBar/types";
import { Duration } from "effect";
import { useLayoutEffect, useRef } from "react";
import { usePrefetch } from "@/lib/prefetch/usePrefetch";

const WARMUP_IDLE_TIMEOUT_MS = Duration.toMillis(Duration.seconds(3));

type TabsNavigation = Pick<BottomTabBarProps["navigation"], "getState" | "preload">;

const whenIdle = (run: () => void) => {
  const request = globalThis.requestIdleCallback;

  if (request === undefined) {
    run();
    return () => undefined;
  }

  const handle = request(run, { timeout: WARMUP_IDLE_TIMEOUT_MS });

  return () => globalThis.cancelIdleCallback(handle);
};

interface TabRootWarmupProps {
  readonly navigation: TabsNavigation;
  readonly route: TabRouteName;
}

export const TabRootWarmup = ({ navigation, route }: TabRootWarmupProps) => {
  const latest = useRef(navigation);

  useLayoutEffect(() => {
    latest.current = navigation;
  });

  const warm = () => {
    const { routes, index } = latest.current.getState();
    if (routes[index]?.name !== route) latest.current.preload(route);
  };

  usePrefetch([
    {
      key: `tab-root:${route}`,
      priority: "background",
      run: () => [{ cleanup: whenIdle(warm) }],
    } satisfies PrefetchJob,
  ]);

  return null;
};
