import type { SidebarSectionEdge, SidebarSectionKey } from "$lib/preferences/types";
import { Array } from "effect";
import { SIDEBAR_SECTION_KEYS } from "$lib/preferences/types";

export const SIDEBAR_WIDTH_MIN_PX = 208;

export const SIDEBAR_WIDTH_DEFAULT_PX = 288;

export const SIDEBAR_WIDTH_MAX_PX = 384;

export const SIDEBAR_WIDTH_STEP_PX = 8;

export interface PlaceSectionOptions {
  readonly order: ReadonlyArray<SidebarSectionKey>;
  readonly key: SidebarSectionKey;
  readonly anchor: SidebarSectionKey;
  readonly edge: SidebarSectionEdge;
}

export const clampSidebarWidth = (width: number) =>
  Number.isFinite(width)
    ? Math.round(Math.min(SIDEBAR_WIDTH_MAX_PX, Math.max(SIDEBAR_WIDTH_MIN_PX, width)))
    : SIDEBAR_WIDTH_DEFAULT_PX;

export const mergeSectionOrder = (
  saved: ReadonlyArray<string>,
  defaults: ReadonlyArray<SidebarSectionKey> = SIDEBAR_SECTION_KEYS,
) => {
  const known = Array.dedupe(Array.intersection(saved, defaults));

  return defaults.reduce((order, key, defaultIndex) => {
    if (order.includes(key)) return order;

    const previous = defaults
      .slice(0, defaultIndex)
      .findLast((candidate) => order.includes(candidate));
    const insertAt = previous === undefined ? 0 : order.indexOf(previous) + 1;

    return order.toSpliced(insertAt, 0, key);
  }, known);
};

export const placeSection = ({ order, key, anchor, edge }: PlaceSectionOptions) => {
  if (key === anchor || !order.includes(key) || !order.includes(anchor)) return order;

  const remaining = order.filter((candidate) => candidate !== key);
  const anchorIndex = remaining.indexOf(anchor);
  const placed = remaining.toSpliced(edge === "before" ? anchorIndex : anchorIndex + 1, 0, key);

  return placed.every((candidate, index) => candidate === order[index]) ? order : placed;
};
