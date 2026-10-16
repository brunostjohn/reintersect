export interface ScrollMetrics {
  readonly scrollLeft: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
}

export interface OverflowEdges {
  readonly start: boolean;
  readonly end: boolean;
  readonly overflowing: boolean;
}

export const NO_OVERFLOW: OverflowEdges = { start: false, end: false, overflowing: false };

const EDGE_SLACK_PX = 1;

export const overflowEdges = ({
  scrollLeft,
  scrollWidth,
  clientWidth,
  scrollHeight,
  clientHeight,
}: ScrollMetrics): OverflowEdges => {
  const offset = Math.abs(scrollLeft);
  const start = offset > EDGE_SLACK_PX;
  const end = offset + clientWidth < scrollWidth - EDGE_SLACK_PX;

  return {
    start,
    end,
    overflowing: start || end || scrollHeight > clientHeight + EDGE_SLACK_PX,
  };
};
