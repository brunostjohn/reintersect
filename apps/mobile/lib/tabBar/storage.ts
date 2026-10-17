import type { TabBarLayout, TabBarScope } from "@/lib/tabBar/types";
import { Option } from "effect";
import Storage from "expo-sqlite/kv-store";
import { DEFAULT_TAB_BAR_LAYOUT, decodeStoredTabBarLayout } from "@/lib/tabBar/layout";

const STORAGE_PREFIX = "reintersect::preferences::tab-bar-layout";

const listeners = new Set<() => void>();
const cache = new Map<string, TabBarLayout>();

export const tabBarLayoutStorageKey = ({ userId, orgId }: TabBarScope) =>
  `${STORAGE_PREFIX}::${userId}::${orgId}`;

const readStored = Option.liftThrowable((key: string) => Storage.getItemSync(key));

const writeStored = Option.liftThrowable((key: string, layout: TabBarLayout) =>
  Storage.setItemSync(key, JSON.stringify(layout)),
);

const removeStored = Option.liftThrowable((key: string) => Storage.removeItemSync(key));

const notify = () => {
  for (const listener of listeners) listener();
};

export const readTabBarLayout = (key: string) => {
  const cached = cache.get(key);
  if (cached) return cached;

  const stored = readStored(key).pipe(
    Option.flatMap(decodeStoredTabBarLayout),
    Option.getOrElse(() => DEFAULT_TAB_BAR_LAYOUT),
  );
  cache.set(key, stored);
  return stored;
};

export const writeTabBarLayout = (key: string, layout: TabBarLayout) => {
  cache.set(key, layout);
  writeStored(key, layout);
  notify();
};

export const clearTabBarLayout = (key: string) => {
  cache.set(key, DEFAULT_TAB_BAR_LAYOUT);
  removeStored(key);
  notify();
};

export const subscribeTabBarLayout = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
