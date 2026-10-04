import { getContext, setContext } from "svelte";

const CONNECT_HYDRATION_KEY = Symbol("connectHydration");

const ALWAYS_HYDRATED = { current: true } as const;

class ConnectHydration {
  #current = $state(false);

  constructor() {
    $effect(() => {
      this.#current = true;
    });
  }

  get current() {
    return this.#current;
  }
}

export const provideConnectHydration = () =>
  setContext(CONNECT_HYDRATION_KEY, new ConnectHydration());

export const useConnectHydration = () =>
  getContext<ConnectHydration | undefined>(CONNECT_HYDRATION_KEY) ?? ALWAYS_HYDRATED;
