const ROW_INSET_PX = 16;
const BAR_INSET_PX = 12;
const BAR_GAP_PX = 6;
const BAR_TOP_PX = -12;
const GROUPED_BAR_TOP_PX = -14;

export const EDITED_INLINE =
  "text-base leading-[1.5] [&>div:first-child]:inline [&>div:first-child>div]:inline [&>div:first-child>div>p:last-child]:inline";

export const chatActionsInset = (tagAtEnd: boolean, tagWidth: number) =>
  tagAtEnd ? ROW_INSET_PX + tagWidth + BAR_GAP_PX : BAR_INSET_PX;

export const chatActionsTop = (grouped: boolean) => (grouped ? GROUPED_BAR_TOP_PX : BAR_TOP_PX);
