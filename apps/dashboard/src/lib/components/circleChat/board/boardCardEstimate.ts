import type { StatusChip } from "$lib/components/circleChat/types";
import type { BoardItem } from "./boardColumns";

const TITLE_CHAR_PX = 6.3;

const SUMMARY_CHAR_PX = 5.5;

const TITLE_LINE_PX = 18;

const SUMMARY_LINE_PX = 16;

const CARD_CHROME_PX = 22;

const SECTION_GAP_PX = 6;

const FOOTER_PX = 18.5;

const CHIP_FOOTER_PX = 22;

const TITLE_INSET_PX = 46;

const COARSE_TITLE_INSET_PX = 54;

const COARSE_TITLE_ROW_PX = 24;

export const LANE_CARD_TEXT_PX = 236;

export const PHONE_CARD_INSET_PX = 46;

export interface BoardCardLayout {
  readonly textWidth: number;
  readonly coarse: boolean;
}

export const showsWaitingChip = ({ phase, waitingOn, waitingOnRoom, label }: StatusChip) =>
  phase === "waiting" && (waitingOn.length > 0 || (waitingOnRoom && label === null));

const textLines = (text: string, width: number, charPx: number) =>
  text.length === 0 ? 0 : Math.min(2, Math.max(1, Math.ceil((text.length * charPx) / width)));

export const boardCardEstimate = ({ card }: BoardItem, { textWidth, coarse }: BoardCardLayout) => {
  const titleWidth = textWidth - (coarse ? COARSE_TITLE_INSET_PX : TITLE_INSET_PX);
  const titleRow = Math.max(
    textLines(card.title, titleWidth, TITLE_CHAR_PX) * TITLE_LINE_PX,
    coarse ? COARSE_TITLE_ROW_PX : TITLE_LINE_PX,
  );
  const summaryLines = card.linePending
    ? 1
    : textLines(card.whereStands?.trim() ?? "", textWidth, SUMMARY_CHAR_PX);
  const waiting = showsWaitingChip(card.status);

  return (
    CARD_CHROME_PX +
    titleRow +
    (summaryLines === 0 ? 0 : SECTION_GAP_PX + summaryLines * SUMMARY_LINE_PX) +
    SECTION_GAP_PX +
    (waiting ? CHIP_FOOTER_PX : FOOTER_PX)
  );
};
