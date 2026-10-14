import type { NavigationTarget, OnNavigate } from "@sveltejs/kit";

interface SidebarSideOptions {
  readonly current: URL;
  readonly target: NavigationTarget | null;
}

const APP_ROUTES = "/(app)";
const CURRENT_ITEM = ':is(a[href], button)[data-active="true"]';
const FIRST_ITEM = "a[href], button:not([disabled])";

export const isSettingsUrl = (url: URL) => url.pathname.startsWith("/settings");

export const sidebarShowsSettings = ({ current, target }: SidebarSideOptions) =>
  isSettingsUrl(target?.route.id?.startsWith(APP_ROUTES) ? target.url : current);

export const crossesSettings = ({ from, to }: Pick<OnNavigate, "from" | "to">) =>
  from !== null && to !== null && isSettingsUrl(from.url) !== isSettingsUrl(to.url);

export const landSidebarFocus = (layer: Element | null) =>
  (
    layer?.querySelector<HTMLElement>(CURRENT_ITEM) ?? layer?.querySelector<HTMLElement>(FIRST_ITEM)
  )?.focus({ preventScroll: true });

export const keepSidebarFocus = () => {
  const swap = document.querySelector<HTMLElement>("[data-sidebar-swap]");

  if (swap === null || !swap.contains(document.activeElement)) return;
  if (swap.dataset.sidebarSwapInput !== "keyboard") return;

  return () => {
    if (document.activeElement !== document.body) return;

    landSidebarFocus(
      swap.querySelector(`[data-sidebar-swap-layer="${swap.dataset.sidebarSwapShown}"]`),
    );
  };
};

export const afterNextPaint = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
