export const AT_END_PX = 4;
export const REENGAGE_PX = 80;
export const AWAY_MIN_PX = 50;
export const LOOKAHEAD_VIEWPORTS = 3;

export interface ViewportMetrics {
  offset: number;
  distance: number;
  viewportHeight: number;
}

interface DistanceOptions {
  offset: number;
  contentHeight: number;
  viewportHeight: number;
}

export const distanceFromEnd = ({ offset, contentHeight, viewportHeight }: DistanceOptions) =>
  contentHeight - offset - viewportHeight;

export const isAtBottom = (metrics: ViewportMetrics | null) =>
  metrics !== null && metrics.distance <= AT_END_PX;

export const isAwayFromBottom = (metrics: ViewportMetrics | null) =>
  metrics !== null && metrics.distance > Math.max(AWAY_MIN_PX, metrics.viewportHeight / 2);

export const nearEdges = ({ offset, distance, viewportHeight }: ViewportMetrics) => {
  const lookahead = viewportHeight * LOOKAHEAD_VIEWPORTS;
  return { start: offset <= lookahead, end: distance <= lookahead };
};

interface NextPinnedOptions {
  pinned: boolean;
  user: boolean;
  rising: boolean;
  distance: number;
  endProven: boolean;
}

export const nextPinned = ({ pinned, user, rising, distance, endProven }: NextPinnedOptions) => {
  if (user && rising && distance >= 1) return false;
  if (endProven && distance <= REENGAGE_PX) return true;

  return pinned;
};
