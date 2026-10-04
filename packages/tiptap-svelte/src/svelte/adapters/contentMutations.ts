import { getContext, setContext } from "svelte";

const CONTENT_MUTATIONS_KEY: unique symbol = Symbol.for("@reintersect/tiptap/content-mutations");

export interface ContentMutations {
  readonly enabled: boolean;
}

export const provideContentMutations = (enabled: () => boolean): ContentMutations => {
  const state: ContentMutations = {
    get enabled() {
      return enabled();
    },
  };

  setContext(CONTENT_MUTATIONS_KEY, state);

  return state;
};

export const useContentMutations = () => {
  const state = getContext<ContentMutations | undefined>(CONTENT_MUTATIONS_KEY);

  return {
    get enabled() {
      return state?.enabled ?? true;
    },
  };
};
