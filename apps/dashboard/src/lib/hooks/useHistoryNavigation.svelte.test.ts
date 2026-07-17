import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { useHistoryNavigation } from "./useHistoryNavigation.svelte";

class NavigationApiMock extends EventTarget {
  canGoBack = false;
  canGoForward = false;
}

const originalNavigationDescriptor = Object.getOwnPropertyDescriptor(window, "navigation");

const setNavigation = (navigation: NavigationApiMock) => {
  Object.defineProperty(window, "navigation", {
    configurable: true,
    value: navigation,
  });
};

const createStore = () => {
  let store: ReturnType<typeof useHistoryNavigation> | undefined;
  const cleanup = $effect.root(() => {
    store = useHistoryNavigation();
  });

  flushSync();
  if (!store) throw new Error("Expected history navigation store");
  return { cleanup, store };
};

afterEach(() => {
  if (originalNavigationDescriptor) {
    Object.defineProperty(window, "navigation", originalNavigationDescriptor);
  } else {
    Reflect.deleteProperty(window, "navigation");
  }
});

describe("useHistoryNavigation", () => {
  it("tracks current Navigation API availability", () => {
    const navigation = new NavigationApiMock();
    navigation.canGoBack = true;
    setNavigation(navigation);

    const { cleanup, store } = createStore();
    expect(store.canGoBack).toBe(true);
    expect(store.canGoForward).toBe(false);

    navigation.canGoBack = false;
    navigation.canGoForward = true;
    navigation.dispatchEvent(new Event("currententrychange"));
    flushSync();

    expect(store.canGoBack).toBe(false);
    expect(store.canGoForward).toBe(true);
    cleanup();
  });

  it("stops tracking when its effect is destroyed", () => {
    const navigation = new NavigationApiMock();
    setNavigation(navigation);

    const { cleanup, store } = createStore();
    cleanup();

    navigation.canGoBack = true;
    navigation.canGoForward = true;
    navigation.dispatchEvent(new Event("currententrychange"));
    flushSync();

    expect(store.canGoBack).toBe(false);
    expect(store.canGoForward).toBe(false);
  });

  it("stays disabled when the Navigation API is unavailable", () => {
    Reflect.deleteProperty(window, "navigation");

    const { cleanup, store } = createStore();
    expect(store.canGoBack).toBe(false);
    expect(store.canGoForward).toBe(false);
    cleanup();
  });
});
