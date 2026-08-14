import type { RowKey } from "./types";
import { getContext, setContext } from "svelte";

const COMPOSER_ANCHOR_CONTEXT_KEY = "zero-virtual-composer-anchor";

export class ComposerAnchor {
  #heldKey = $state<RowKey | null>(null);

  get heldKey() {
    return this.#heldKey;
  }

  hold(key: RowKey) {
    this.#heldKey = key;
    return () => {
      if (this.#heldKey === key) this.#heldKey = null;
    };
  }
}

export const provideComposerAnchor = (anchor: ComposerAnchor) =>
  setContext(COMPOSER_ANCHOR_CONTEXT_KEY, anchor);

export const useComposerAnchor = () =>
  getContext<ComposerAnchor | undefined>(COMPOSER_ANCHOR_CONTEXT_KEY);
