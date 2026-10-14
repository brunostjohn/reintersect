import { getContext, hasContext, setContext, untrack } from "svelte";

export interface SidebarSwapState {
  readonly appHidden: boolean;
  readonly appStill: boolean;
  readonly appDeparture: URL | undefined;
  armSettings(): () => void;
}

const SIDEBAR_SWAP_CONTEXT_KEY = Symbol("sidebarSwap");

export const provideSidebarSwap = (state: SidebarSwapState) =>
  setContext(SIDEBAR_SWAP_CONTEXT_KEY, state);

export const useSidebarSwap = () =>
  hasContext(SIDEBAR_SWAP_CONTEXT_KEY)
    ? getContext<SidebarSwapState>(SIDEBAR_SWAP_CONTEXT_KEY)
    : undefined;

export const useSettingsSidebarArm = (active: () => boolean) => {
  const swap = useSidebarSwap();

  $effect(() => {
    if (active()) return untrack(() => swap?.armSettings());
  });
};
