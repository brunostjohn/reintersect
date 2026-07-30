import type { PickerRow, PickerSectionId } from "#lib/components/emojiPicker/emojiPickerRows.js";
import { SECTION_HEADER_HEIGHT } from "#lib/components/emojiPicker/emojiPickerRows.js";

export const STICKY_SECTION_HANDOFF_LEAD = 10;

interface GetStickySectionOptions {
  getItemOffset: (index: number) => number;
  headerRowIndexes: number[];
  rows: PickerRow[];
  scrollOffset: number;
}

export interface StickySection {
  incoming: { label: string; offset: number } | null;
  label: string;
  pushOffset: number;
  sectionId: PickerSectionId;
}

export const getStickySection = ({
  getItemOffset,
  headerRowIndexes,
  rows,
  scrollOffset,
}: GetStickySectionOptions): StickySection | null => {
  const headerPair = getActiveHeaderPair({ getItemOffset, headerRowIndexes, scrollOffset });
  if (!headerPair) return null;

  const activeRow = rows[headerPair.activeIndex];
  if (!activeRow || activeRow.type !== "header") return null;

  const incomingHeader = getIncomingHeader({
    getItemOffset,
    nextIndex: headerPair.nextIndex,
    rows,
    scrollOffset,
  });

  return {
    incoming: incomingHeader
      ? {
          label: incomingHeader.label,
          offset: incomingHeader.offset,
        }
      : null,
    label: activeRow.label,
    pushOffset: incomingHeader?.pushOffset ?? 0,
    sectionId: activeRow.sectionId,
  };
};

interface GetActiveHeaderPairOptions {
  getItemOffset: (index: number) => number;
  headerRowIndexes: number[];
  scrollOffset: number;
}

const getActiveHeaderPair = ({
  getItemOffset,
  headerRowIndexes,
  scrollOffset,
}: GetActiveHeaderPairOptions) => {
  let activeIndex: number | null = null;
  let nextIndex: number | null = null;

  for (const headerIndex of headerRowIndexes) {
    if (getItemOffset(headerIndex) <= scrollOffset) {
      activeIndex = headerIndex;
      continue;
    }

    nextIndex = headerIndex;
    break;
  }

  return activeIndex === null ? null : { activeIndex, nextIndex };
};

interface GetIncomingHeaderOptions {
  getItemOffset: (index: number) => number;
  nextIndex: number | null;
  rows: PickerRow[];
  scrollOffset: number;
}

const getIncomingHeader = ({
  getItemOffset,
  nextIndex,
  rows,
  scrollOffset,
}: GetIncomingHeaderOptions) => {
  if (nextIndex === null) return null;

  const nextRow = rows[nextIndex];
  if (!nextRow || nextRow.type !== "header") return null;

  const distanceToNextHeader = getItemOffset(nextIndex) - scrollOffset;
  if (distanceToNextHeader >= SECTION_HEADER_HEIGHT + STICKY_SECTION_HANDOFF_LEAD) {
    return null;
  }

  return {
    label: nextRow.label,
    offset: Math.max(0, distanceToNextHeader),
    pushOffset: Math.min(0, distanceToNextHeader - SECTION_HEADER_HEIGHT),
  };
};
