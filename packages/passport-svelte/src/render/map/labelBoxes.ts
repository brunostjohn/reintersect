import type { Viewport } from "#geometry/types.ts";
import type { LabelAnchor, LabelBox } from "./types";

const EDGE_MARGIN_PX = 8;

export const boxAround = ({ x, y, r }: Pick<LabelAnchor, "x" | "y" | "r">) => ({
  x0: x - r,
  y0: y - r,
  x1: x + r,
  y1: y + r,
});

export const padBox = (box: LabelBox, pad: number) => ({
  x0: box.x0 - pad,
  y0: box.y0 - pad,
  x1: box.x1 + pad,
  y1: box.y1 + pad,
});

export const overlapsAny = (box: LabelBox, placed: readonly LabelBox[]) =>
  placed.some(
    (other) => box.x0 < other.x1 && box.x1 > other.x0 && box.y0 < other.y1 && box.y1 > other.y0,
  );

export const insideViewport = (box: LabelBox, { width, height }: Viewport) =>
  box.x0 >= EDGE_MARGIN_PX &&
  box.y0 >= EDGE_MARGIN_PX &&
  box.x1 <= width - EDGE_MARGIN_PX &&
  box.y1 <= height - EDGE_MARGIN_PX;
