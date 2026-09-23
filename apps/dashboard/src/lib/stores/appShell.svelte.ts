import type { Snippet } from "svelte";
import { getContext, setContext } from "svelte";

class AppShellContext {
  mainContent = $state<HTMLElement | null>(null);

  #mobileTopbar = $state.raw<Snippet | null>(null);

  get mobileTopbar() {
    return this.#mobileTopbar;
  }

  setMobileTopbar = (snippet: Snippet) => {
    this.#mobileTopbar = snippet;

    return () => {
      if (this.#mobileTopbar === snippet) this.#mobileTopbar = null;
    };
  };
}

const APP_SHELL_CONTEXT_KEY = Symbol("appShell");

export const setAppShellContext = () => {
  const context = new AppShellContext();
  setContext(APP_SHELL_CONTEXT_KEY, context);
  return context;
};

export const useAppShellContext = () => getContext<AppShellContext>(APP_SHELL_CONTEXT_KEY);
