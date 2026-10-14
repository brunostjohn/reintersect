import {
  SIDEBAR_WIDTH_MAX_PX,
  SIDEBAR_WIDTH_MIN_PX,
  SIDEBAR_WIDTH_STEP_PX,
} from "$lib/preferences/sidebarLayout";

export const RESIZE_HANDLE_PX = 1;

export const DOCKED_SIDEBAR_CLASS =
  "h-full w-full bg-background desktop:bg-transparent desktop:pt-8 desktop:not-selectable";

export interface SidebarPaneSizesOptions {
  readonly width: number;
  readonly groupWidth: number;
}

export interface SidebarWidthOptions {
  readonly size: number;
  readonly groupWidth: number;
}

const panesWidth = (groupWidth: number) => Math.max(1, groupWidth - RESIZE_HANDLE_PX);

const percentOf = (px: number, groupWidth: number) =>
  Math.min(100, (px / panesWidth(groupWidth)) * 100);

export const sidebarPaneSizes = ({ width, groupWidth }: SidebarPaneSizesOptions) => ({
  size: percentOf(width, groupWidth),
  min: percentOf(SIDEBAR_WIDTH_MIN_PX, groupWidth),
  max: percentOf(SIDEBAR_WIDTH_MAX_PX, groupWidth),
  keyboardStep: percentOf(SIDEBAR_WIDTH_STEP_PX, groupWidth),
});

export const sidebarWidthFromSize = ({ size, groupWidth }: SidebarWidthOptions) =>
  (size / 100) * panesWidth(groupWidth);
