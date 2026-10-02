import { watch } from "runed";
import { onMount } from "svelte";

interface PanelTabFocusOptions {
  readonly active: () => boolean;
  readonly focusSignal: () => number;
  readonly claimFocus: () => boolean;
  readonly focus: () => void;
}

export const usePanelTabFocus = ({
  active,
  focusSignal,
  claimFocus,
  focus,
}: PanelTabFocusOptions) => {
  const take = () => {
    if (active() && claimFocus()) focus();
  };

  onMount(take);
  watch(focusSignal, take, { lazy: true });
};
