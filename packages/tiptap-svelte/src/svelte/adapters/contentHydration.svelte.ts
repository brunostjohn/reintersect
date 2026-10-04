import { getContext, setContext } from "svelte";

const CONTENT_HYDRATION_KEY: unique symbol = Symbol.for("@reintersect/tiptap/content-hydration");

export interface ContentHydration {
  readonly current: boolean;
}

const HYDRATED: ContentHydration = { current: true };

class ContentHydrationGate implements ContentHydration {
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

export const provideContentHydration = (): ContentHydration =>
  setContext(CONTENT_HYDRATION_KEY, new ContentHydrationGate());

export const useContentHydration = () =>
  getContext<ContentHydration | undefined>(CONTENT_HYDRATION_KEY) ?? HYDRATED;
