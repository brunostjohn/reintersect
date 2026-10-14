export const ACTIVITY_LIST_WIDTH_MIN_PX = 304;

export const ACTIVITY_LIST_WIDTH_DEFAULT_PX = 352;

export const ACTIVITY_LIST_WIDTH_MAX_PX = 480;

export const ACTIVITY_LIST_WIDTH_STEP_PX = 8;

export const ACTIVITY_DETAIL_MIN_PX = 384;

export const ACTIVITY_RESIZE_HANDLE_PX = 1;

export interface ActivityPaneSizesOptions {
  readonly width: number;
  readonly groupWidth: number;
}

export interface ActivityListWidthOptions {
  readonly size: number;
  readonly groupWidth: number;
}

const panesWidth = (groupWidth: number) => Math.max(1, groupWidth - ACTIVITY_RESIZE_HANDLE_PX);

const percentOf = (px: number, groupWidth: number) =>
  Math.min(100, (px / panesWidth(groupWidth)) * 100);

export const clampActivityListWidth = (width: number) =>
  Number.isFinite(width)
    ? Math.round(Math.min(ACTIVITY_LIST_WIDTH_MAX_PX, Math.max(ACTIVITY_LIST_WIDTH_MIN_PX, width)))
    : ACTIVITY_LIST_WIDTH_DEFAULT_PX;

export const activityPaneSizes = ({ width, groupWidth }: ActivityPaneSizesOptions) => ({
  size: percentOf(width, groupWidth),
  min: percentOf(ACTIVITY_LIST_WIDTH_MIN_PX, groupWidth),
  max: percentOf(ACTIVITY_LIST_WIDTH_MAX_PX, groupWidth),
  detailMin: percentOf(ACTIVITY_DETAIL_MIN_PX, groupWidth),
  keyboardStep: percentOf(ACTIVITY_LIST_WIDTH_STEP_PX, groupWidth),
});

export const activityListWidthFromSize = ({ size, groupWidth }: ActivityListWidthOptions) =>
  (size / 100) * panesWidth(groupWidth);
