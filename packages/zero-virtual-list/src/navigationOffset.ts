import type { EnsureVisibleOffsetOptions, NavigationOffsetOptions } from "./types";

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

export const ensureVisibleOffset = ({
  rowStart,
  rowHeight,
  viewportHeight,
  scrollHeight,
  insetTop,
  insetBottom,
  scrollOffset,
}: EnsureVisibleOffsetOptions) => {
  const top = scrollOffset + insetTop;
  const bottom = scrollOffset + viewportHeight - insetBottom;
  const rowEnd = rowStart + rowHeight;
  const available = Math.max(0, bottom - top);
  if (rowHeight > available && rowStart <= top && rowEnd >= bottom) return scrollOffset;
  if (rowStart >= top && rowEnd <= bottom) return scrollOffset;

  const offset =
    rowStart < top || rowHeight > available
      ? rowStart - insetTop
      : rowEnd - viewportHeight + insetBottom;
  return Math.max(0, Math.min(offset, scrollHeight - viewportHeight));
};
