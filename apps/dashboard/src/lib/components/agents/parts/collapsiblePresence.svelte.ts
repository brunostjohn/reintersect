import { untrack } from "svelte";

export const COLLAPSIBLE_CLOSE_MS = 200;

export const createCollapsiblePresence = (getOpen: () => boolean) => {
  let present = $state(untrack(getOpen));

  $effect(() => {
    if (getOpen()) {
      present = true;
      return;
    }

    if (!untrack(() => present)) return;

    const timer = setTimeout(() => (present = false), COLLAPSIBLE_CLOSE_MS);

    return () => clearTimeout(timer);
  });

  return {
    get present() {
      return present;
    },
  };
};
