import type { NavigationOffsetOptions } from "./types";

export const navigationOffset = ({
  rowStart,
  rowHeight,
  viewportHeight,
  scrollHeight,
  insetTop,
  insetBottom,
}: NavigationOffsetOptions) => {
  const available = Math.max(0, viewportHeight - insetTop - insetBottom);
  const offset = rowStart - insetTop - Math.max(0, (available - rowHeight) / 2);
  return Math.max(0, Math.min(offset, scrollHeight - viewportHeight));
};
