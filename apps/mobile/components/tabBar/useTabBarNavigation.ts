import type { Href } from "expo-router";
import type { TabItemTarget, TabsHandle } from "@/components/tabBar/types";
import type { TabRouteName } from "@/lib/tabBar/types";
import { useRouter } from "expo-router";
import { CommonActions } from "expo-router/react-navigation";
import { useLayoutEffect, useRef } from "react";

export const useTabBarNavigation = ({ navigation }: Pick<TabsHandle, "navigation">) => {
  const router = useRouter();
  const latest = useRef(navigation);

  useLayoutEffect(() => {
    latest.current = navigation;
  });

  const pressTab = (name: TabRouteName) => {
    const tabs = latest.current;
    const current = tabs.getState();
    const route = current.routes.find((entry) => entry.name === name);
    if (!route) return;

    const focused = current.routes[current.index]?.key === route.key;
    const event = tabs.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (focused || event.defaultPrevented) return;
    tabs.dispatch({ ...CommonActions.navigate(route), target: current.key });
  };

  const go = (target: TabItemTarget) => {
    if (target.type === "tab") {
      pressTab(target.route);
      return;
    }
    router.push(target.path as Href);
  };

  return { go, pressTab };
};
