import { getContext, setContext } from "svelte";

export interface TextReactionResolution {
  readonly orphanedKeys: ReadonlySet<string>;
}

type TextReactionResolutionGetter = () => TextReactionResolution;

const TEXT_REACTION_RESOLUTION_CONTEXT = Symbol("textReactionResolution");

const UNRESOLVED_TEXT_REACTIONS: TextReactionResolution = { orphanedKeys: new Set() };

export const provideTextReactionResolution = (get: TextReactionResolutionGetter) => {
  setContext(TEXT_REACTION_RESOLUTION_CONTEXT, get);
};

export const useTextReactionResolution = () => {
  const get =
    getContext<TextReactionResolutionGetter | undefined>(TEXT_REACTION_RESOLUTION_CONTEXT) ??
    (() => UNRESOLVED_TEXT_REACTIONS);

  return {
    get orphanedKeys() {
      return get().orphanedKeys;
    },
  };
};
