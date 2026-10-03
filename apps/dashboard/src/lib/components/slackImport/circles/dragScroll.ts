export const EDGE_ZONE_PX = 40;

export const MAX_SCROLL_STEP_PX = 12;

export interface ScrollBounds {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

export interface DragPoint {
  readonly x: number;
  readonly y: number;
}

const stepFor = (distance: number) =>
  Math.ceil(MAX_SCROLL_STEP_PX * (1 - Math.max(0, distance) / EDGE_ZONE_PX));

export const edgeScrollStep = (bounds: ScrollBounds, { x, y }: DragPoint) => {
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return 0;

  const fromTop = y - bounds.top;
  const fromBottom = bounds.bottom - y;

  if (fromTop < EDGE_ZONE_PX) return -stepFor(fromTop);
  if (fromBottom < EDGE_ZONE_PX) return stepFor(fromBottom);

  return 0;
};
