import type { Snippet } from "svelte";
import { getContext, setContext, untrack } from "svelte";
import { page } from "$app/state";

class AppShellContext {
  hideMobileTopbar = $state(false);
  mainContent = $state<HTMLElement | null>(null);

  #mobileTopbar = $state.raw<Snippet | null>(null);
  #mobileTopbarRouteId = $state<string | null>(null);

  get mobileTopbar() {
    return page.route.id === this.#mobileTopbarRouteId ? this.#mobileTopbar : null;
  }

  setMobileTopbar = (snippet: Snippet) => {
    this.#mobileTopbarRouteId = untrack(() => page.route.id);
    this.#mobileTopbar = snippet;

    return () => {
      if (this.#mobileTopbar === snippet) this.#mobileTopbar = null;
    };
  };

  setHideMobileTopbar = (value: boolean) => {
    this.hideMobileTopbar = value;
  };
}

const APP_SHELL_CONTEXT_KEY = Symbol("appShell");

export const setAppShellContext = () => {
  const context = new AppShellContext();
  setContext(APP_SHELL_CONTEXT_KEY, context);
  return context;
};

export const useAppShellContext = () => getContext<AppShellContext>(APP_SHELL_CONTEXT_KEY);
