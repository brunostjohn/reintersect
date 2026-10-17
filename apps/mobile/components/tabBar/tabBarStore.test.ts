/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { TabsHandle } from "@/components/tabBar/types";
import { TabBarStore } from "@/components/tabBar/tabBarStore";
import { SEARCH_TAB_ROUTE, TAB_ROUTES } from "@/lib/tabBar/destinations";

jest.mock("@/components/tabBar/barMotion", () => {
  const mutable = (value: number) => {
    const state = { value };

    return {
      get: () => state.value,
      set: (next: number) => {
        state.value = next;
      },
    };
  };

  return {
    BAR_CANCEL_HOLD_MS: 120,
    createBarMotion: () => ({ shift: mutable(0), presence: mutable(1) }),
    leaveBar: jest.fn(),
    returnBar: jest.fn(),
  };
});

const navigation = {} as TabsHandle["navigation"];

const handle = (focusedRoute: string | undefined): TabsHandle => ({
  navigation,
  tabsKey: "tabs",
  focusedRoute,
});

const listen = (store: TabBarStore) => {
  const calls = { count: 0 };

  store.subscribe(() => {
    calls.count += 1;
  });

  return calls;
};

describe("TabBarStore.setTabsHandle", () => {
  it("publishes the focused bar tab as the last tab in the same update", () => {
    const store = new TabBarStore();
    const calls = listen(store);

    store.setTabsHandle(handle(TAB_ROUTES.inbox));

    expect(calls.count).toBe(1);
    expect(store.read().lastTab).toBe(TAB_ROUTES.inbox);
    expect(store.read().tabsHandle?.focusedRoute).toBe(TAB_ROUTES.inbox);
  });

  it("keeps the last bar tab while Search is focused", () => {
    const store = new TabBarStore();

    store.setTabsHandle(handle(TAB_ROUTES.agents));
    store.setTabsHandle(handle(SEARCH_TAB_ROUTE));

    expect(store.read().lastTab).toBe(TAB_ROUTES.agents);
    expect(store.read().tabsHandle?.focusedRoute).toBe(SEARCH_TAB_ROUTE);
  });

  it("does not publish an unchanged handle", () => {
    const store = new TabBarStore();

    store.setTabsHandle(handle(TAB_ROUTES.home));
    const calls = listen(store);

    store.setTabsHandle(handle(TAB_ROUTES.home));

    expect(calls.count).toBe(0);
  });
});
