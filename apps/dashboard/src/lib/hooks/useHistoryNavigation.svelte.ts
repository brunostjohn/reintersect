import { getAbortSignal } from "svelte";

interface NavigationApi extends EventTarget {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
}

export const useHistoryNavigation = () => {
  let canGoBack = $state(false);
  let canGoForward = $state(false);

  $effect(() => {
    if (typeof window === "undefined" || !("navigation" in window)) return;
    const navigation = window.navigation as NavigationApi;

    const updateNavigationState = () => {
      const { canGoBack: nextCanGoBack, canGoForward: nextCanGoForward } = navigation;
      canGoBack = nextCanGoBack;
      canGoForward = nextCanGoForward;
    };

    updateNavigationState();
    navigation.addEventListener("currententrychange", updateNavigationState, {
      signal: getAbortSignal(),
    });
  });

  return {
    get canGoBack() {
      return canGoBack;
    },
    get canGoForward() {
      return canGoForward;
    },
  };
};
