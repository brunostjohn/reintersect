import { readable } from "svelte/store";

export const reactiveQueryArgs = <T>(cb: () => T) =>
  readable(cb(), (set) => {
    $effect.pre(() => {
      set(cb());
    });
  });
