export const SLASH_MENU_ROW_PX = 44;

const OVERSCAN_ROWS = 4;

const UNMEASURED_ROWS = 12;

interface MenuWindowOptions {
  readonly count: number;
  readonly scrollTop: number;
  readonly viewportHeight: number;
}

export const menuWindow = ({ count, scrollTop, viewportHeight }: MenuWindowOptions) => {
  if (viewportHeight <= 0) return { start: 0, end: Math.min(count, UNMEASURED_ROWS) };

  return {
    start: Math.max(0, Math.floor(scrollTop / SLASH_MENU_ROW_PX) - OVERSCAN_ROWS),
    end: Math.min(
      count,
      Math.ceil((scrollTop + viewportHeight) / SLASH_MENU_ROW_PX) + OVERSCAN_ROWS,
    ),
  };
};

interface RevealRowOptions {
  readonly index: number;
  readonly scrollTop: number;
  readonly viewportHeight: number;
}

export const scrollTopRevealing = ({ index, scrollTop, viewportHeight }: RevealRowOptions) => {
  const top = index * SLASH_MENU_ROW_PX;
  const bottom = top + SLASH_MENU_ROW_PX;

  if (top < scrollTop) return top;
  if (bottom > scrollTop + viewportHeight) return bottom - viewportHeight;

  return scrollTop;
};
