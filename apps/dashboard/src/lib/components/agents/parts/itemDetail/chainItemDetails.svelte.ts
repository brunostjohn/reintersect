import type { ChainItemDetail, ChainItemDetails } from "./types";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

export const useChainItemDetails = (): ChainItemDetails => {
  const details = new SvelteMap<number, ChainItemDetail>();

  return {
    detail: (partIndex) => details.get(partIndex),
    register: (partIndex, detail) => {
      untrack(() => details.set(partIndex, detail));

      return () =>
        untrack(() => {
          if (details.get(partIndex) === detail) details.delete(partIndex);
        });
    },
  };
};
