export const LOOKAHEAD_VIEWPORTS = 2.5;
export const PAGE_LOOKAHEAD_FRACTION = 0.6;
export const CHASE_LOOKAHEAD_PX = 8000;
export const LOOKAHEAD_CHAIN_CAP = 0.9;
export const LOOKAHEAD_FLOOR_PX = 2000;

export interface LookaheadInputs {
  viewportHeight: number;
  viewports?: number;
  pageContentPx: number;
  pageEstimatePx: number;
  chasing: boolean;
}

const chasedLookaheadPx = (pageContentPx: number, pageEstimatePx: number) =>
  Math.min(
    Math.max(CHASE_LOOKAHEAD_PX, PAGE_LOOKAHEAD_FRACTION * pageContentPx),
    LOOKAHEAD_CHAIN_CAP * Math.min(pageContentPx, pageEstimatePx),
  );

export const lookaheadPx = ({
  viewportHeight,
  viewports = LOOKAHEAD_VIEWPORTS,
  pageContentPx,
  pageEstimatePx,
  chasing,
}: LookaheadInputs) =>
  Math.max(
    LOOKAHEAD_VIEWPORTS * viewportHeight,
    Math.min(viewports * viewportHeight, LOOKAHEAD_CHAIN_CAP * pageEstimatePx),
    chasing ? chasedLookaheadPx(pageContentPx, pageEstimatePx) : 0,
    LOOKAHEAD_FLOOR_PX,
  );
