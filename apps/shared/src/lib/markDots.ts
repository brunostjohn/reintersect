export interface MarkDot {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly slip: { readonly x: number; readonly y: number };
}

export const MARK_DOT_RADIUS = 12.235;

export const MARK_RING_WIDTH = 2.25;

export const MARK_WIDTH = 122.35;

export const MARK_HEIGHT = 132.138;

export const MARK_VIEW_BOX = `0 0 ${MARK_WIDTH} ${MARK_HEIGHT}`;

export const MARK_WRITTEN_DOTS = 5;

export const MARK_DOTS: readonly MarkDot[] = [
  { key: "top", x: 61.175, y: 12.235, slip: { x: -4, y: -7 } },
  { key: "upper-left", x: 12.235, y: 39.152, slip: { x: -8, y: 3 } },
  { key: "upper-right", x: 110.115, y: 39.152, slip: { x: 7, y: -5 } },
  { key: "centre", x: 61.175, y: 66.069, slip: { x: 2, y: 6 } },
  { key: "inner-left", x: 36.705, y: 79.528, slip: { x: -6, y: 8 } },
  { key: "inner-right", x: 85.645, y: 79.528, slip: { x: 9, y: 2 } },
  { key: "lower-left", x: 12.235, y: 92.986, slip: { x: -3, y: -6 } },
  { key: "middle", x: 61.175, y: 92.986, slip: { x: 5, y: 9 } },
  { key: "lower-right", x: 110.115, y: 92.986, slip: { x: 6, y: -8 } },
  { key: "bottom", x: 61.175, y: 119.903, slip: { x: -5, y: 4 } },
];
