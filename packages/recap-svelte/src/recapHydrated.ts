import { getContext, setContext } from "svelte";

const RECAP_HYDRATED_KEY = Symbol("recap-hydrated");

const ALWAYS_HYDRATED = () => true;

export const provideRecapHydrated = (hydrated: () => boolean) =>
  setContext(RECAP_HYDRATED_KEY, hydrated);

export const useRecapHydrated = () =>
  getContext<(() => boolean) | undefined>(RECAP_HYDRATED_KEY) ?? ALWAYS_HYDRATED;
