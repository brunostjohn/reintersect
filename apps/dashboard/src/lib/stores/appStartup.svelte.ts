import { getContext, onDestroy, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const APP_STARTUP_CONTEXT_KEY = Symbol("appStartup");
export const APP_STARTUP_TIMEOUT_MS = 8000;
export const UNNAMED_STARTUP_CHECK = "unnamed";

interface StartupCheck {
  readonly name: string;
  readonly read: () => boolean;
}

export class AppStartup {
  #checks = new SvelteMap<symbol, StartupCheck>();
  #revealed = $state(false);

  get pending() {
    return !this.#revealed;
  }

  get ready() {
    return this.#checks.size > 0 && [...this.#checks.values()].every(({ read }) => read());
  }

  get pendingNames() {
    return [...this.#checks.values()].filter(({ read }) => !read()).map(({ name }) => name);
  }

  register(read: () => boolean, name: string = UNNAMED_STARTUP_CHECK) {
    const key = Symbol(name);
    this.#checks.set(key, { name, read });
    return () => this.#checks.delete(key);
  }

  reveal() {
    this.#revealed = true;
  }
}

export const provideAppStartup = () => {
  const startup = new AppStartup();
  setContext(APP_STARTUP_CONTEXT_KEY, startup);
  return startup;
};

export const useAppStartupReady = (read: () => boolean, name?: string) => {
  const startup = useAppStartup();
  if (startup) onDestroy(startup.register(read, name));
};

export const useAppStartup = () => getContext<AppStartup | undefined>(APP_STARTUP_CONTEXT_KEY);
