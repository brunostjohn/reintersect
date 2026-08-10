import { getContext, setContext } from "svelte";

class AppShellContext {
  shouldPadMainForTopbar = $state(true);
  mainContent = $state<HTMLElement | null>(null);

  setShouldPadMainForTopbar = (value: boolean) => {
    this.shouldPadMainForTopbar = value;
  };
}

const APP_SHELL_CONTEXT_KEY = Symbol("appShell");

export const setAppShellContext = () => {
  const context = new AppShellContext();
  setContext(APP_SHELL_CONTEXT_KEY, context);
  return context;
};

export const useAppShellContext = () => getContext<AppShellContext>(APP_SHELL_CONTEXT_KEY);
