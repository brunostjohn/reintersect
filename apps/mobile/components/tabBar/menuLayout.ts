import type { TabMenuRowModel } from "@/components/tabBar/types";
import { Array } from "effect";
import { TAB_MENU_PADDING, TAB_MENU_ROW_HEIGHT } from "@/lib/tabBar/geometry";

export const TAB_MENU_SEPARATOR_GAP = 8;
export const TAB_MENU_SEPARATOR_HEIGHT = TAB_MENU_SEPARATOR_GAP * 2 + 1;

export const startsGroup = (row: TabMenuRowModel) => row.type === "item" && row.groupStart;

export const menuLayout = (rows: ReadonlyArray<TabMenuRowModel>) => {
  const groupsThrough = Array.scan(rows, 0, (groups, row) => groups + Number(startsGroup(row)));
  const tops = groupsThrough
    .slice(1)
    .map((groups, index) => index * TAB_MENU_ROW_HEIGHT + groups * TAB_MENU_SEPARATOR_HEIGHT);
  const last = tops.at(-1);
  const end = last === undefined ? 0 : last + TAB_MENU_ROW_HEIGHT;

  return { tops, contentHeight: end + TAB_MENU_PADDING * 2 };
};

export interface MenuViewportOptions {
  readonly contentHeight: number;
  readonly available: number;
}

export const menuViewportHeight = ({ contentHeight, available }: MenuViewportOptions) =>
  Math.max(Math.min(contentHeight, available), 0);

export interface MenuRowUnderOptions {
  readonly y: number;
  readonly contentTop: number;
  readonly viewportTop: number;
  readonly viewportBottom: number;
  readonly tops: ReadonlyArray<number>;
}

export const menuRowUnder = ({
  y,
  contentTop,
  viewportTop,
  viewportBottom,
  tops,
}: MenuRowUnderOptions) => {
  "worklet";
  if (y < viewportTop || y > viewportBottom) return -1;
  const offset = y - contentTop;

  return tops.findIndex((top) => offset >= top && offset < top + TAB_MENU_ROW_HEIGHT);
};
