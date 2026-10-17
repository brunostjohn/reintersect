import type { BottomTabBarProps } from "expo-router/js-tabs";
import type { PrefetchJob } from "@/lib/prefetch/types";
import { Duration } from "effect";
import { useLayoutEffect, useRef } from "react";
import { useAgentsEnabled } from "@/components/PosthogTracker";
import { usePrefetch } from "@/lib/prefetch/usePrefetch";
import { TAB_ROUTES } from "@/lib/tabBar/destinations";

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

const warmAgentsTab = (navigation: TabsNavigation) => {
  const { routes, index } = navigation.getState();

  if (routes[index]?.name !== TAB_ROUTES.agents) navigation.preload(TAB_ROUTES.agents);
};

const agentsTabWarmupJob = (warm: () => void) =>
  ({
    key: "agents:tab",
    priority: "background",
    run: () => [{ cleanup: whenIdle(warm) }],
  }) satisfies PrefetchJob;

interface AgentsTabWarmupProps {
  readonly navigation: TabsNavigation;
}

export const AgentsTabWarmup = ({ navigation }: AgentsTabWarmupProps) => {
  const enabled = useAgentsEnabled() === true;
  const latest = useRef(navigation);

  useLayoutEffect(() => {
    latest.current = navigation;
  });

  usePrefetch([agentsTabWarmupJob(() => warmAgentsTab(latest.current))], enabled);

  return null;
};
