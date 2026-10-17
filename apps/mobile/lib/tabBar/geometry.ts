export const TAB_BAR_HEIGHT = 56;
export const TAB_BAR_RADIUS = 28;
export const TAB_BAR_GUTTER = 16;
export const TAB_BAR_SEARCH_GAP = 12;
export const TAB_BAR_ACCESSORY_HEIGHT = 48;
export const TAB_BAR_ACCESSORY_GAP = 8;
export const TAB_MENU_ROW_HEIGHT = 44;
export const TAB_MENU_PADDING = 8;
export const TAB_MENU_TOP_MARGIN = 24;

const HOME_INDICATOR_OVERLAP = 12;
const MIN_BOTTOM_OFFSET = 12;
const CONTENT_GAP = 8;

export const tabBarBottomOffset = (safeBottom: number) =>
  safeBottom > 0
    ? Math.max(safeBottom - HOME_INDICATOR_OVERLAP, MIN_BOTTOM_OFFSET)
    : MIN_BOTTOM_OFFSET;

export interface TabBarClearanceOptions {
  readonly safeBottom: number;
  readonly accessory: boolean;
}

export const tabBarClearance = ({ safeBottom, accessory }: TabBarClearanceOptions) =>
  tabBarBottomOffset(safeBottom) +
  TAB_BAR_HEIGHT -
  safeBottom +
  CONTENT_GAP +
  (accessory ? TAB_BAR_ACCESSORY_HEIGHT + TAB_BAR_ACCESSORY_GAP : 0);
