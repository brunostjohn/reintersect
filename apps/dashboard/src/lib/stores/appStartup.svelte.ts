import { getContext, onDestroy, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const APP_STARTUP_CONTEXT_KEY = Symbol("appStartup");
export const APP_STARTUP_TIMEOUT_MS = 8000;

export class AppStartup {
  #checks = new SvelteMap<symbol, () => boolean>();
  #revealed = $state(false);

  get pending() {
    return !this.#revealed;
  }

  get ready() {
    return this.#checks.size > 0 && [...this.#checks.values()].every((read) => read());
  }

  register(read: () => boolean) {
    const key = Symbol();
    this.#checks.set(key, read);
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

export const useAppStartupReady = (read: () => boolean) => {
  const startup = useAppStartup();
  if (startup) onDestroy(startup.register(read));
};

export const useAppStartup = () => getContext<AppStartup | undefined>(APP_STARTUP_CONTEXT_KEY);
