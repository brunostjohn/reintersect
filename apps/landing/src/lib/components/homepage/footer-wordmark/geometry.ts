import type { WordmarkPoint, WordmarkViewBox } from "./types";

export const WORDMARK_VIEW_BOX: WordmarkViewBox = { x: 154, y: 16, width: 555, height: 78 };
export const WORDMARK_SPOTLIGHT_RADIUS = 140;
export const WORDMARK_DRAW_MS = 1600;
export const WORDMARK_GLYPH_STAGGER_MS = 70;
export const WORDMARK_DRAW_THRESHOLD = 0.35;
export const WORDMARK_SETTLE_DISTANCE = 0.05;

export const wordmarkCentre = (viewBox: WordmarkViewBox): WordmarkPoint => ({
  x: viewBox.x + viewBox.width / 2,
  y: viewBox.y + viewBox.height / 2,
});

interface ProjectPointerOptions {
  clientX: number;
  clientY: number;
  rect: Pick<DOMRectReadOnly, "left" | "top" | "width" | "height">;
  viewBox: WordmarkViewBox;
}

export const projectPointer = ({
  clientX,
  clientY,
  rect,
  viewBox,
}: ProjectPointerOptions): WordmarkPoint => ({
  x: viewBox.x + ((clientX - rect.left) / Math.max(rect.width, 1)) * viewBox.width,
  y: viewBox.y + ((clientY - rect.top) / Math.max(rect.height, 1)) * viewBox.height,
});

interface SmoothTowardsOptions {
  current: WordmarkPoint;
  target: WordmarkPoint;
  deltaMs: number;
}

export const smoothTowards = ({ current, target, deltaMs }: SmoothTowardsOptions) => {
  const weight = 1 - Math.exp(-Math.max(deltaMs, 16) / 100);
  const next = {
    x: current.x + (target.x - current.x) * weight,
    y: current.y + (target.y - current.y) * weight,
  };
  const settled =
    Math.abs(target.x - next.x) <= WORDMARK_SETTLE_DISTANCE &&
    Math.abs(target.y - next.y) <= WORDMARK_SETTLE_DISTANCE;

  return settled ? { point: target, settled } : { point: next, settled };
};
