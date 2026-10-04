import type { TextReactionMarkerRow } from "./types.ts";
import { Array, Number, Option, Order, pipe } from "effect";

export const TEXT_REACTION_MARKER_MAX_EMOJIS = 3;
export const TEXT_REACTION_MARKER_HEIGHT_PX = 22;
export const TEXT_REACTION_MARKER_GAP_PX = 6;
export const TEXT_REACTION_MARKER_TAIL_INSET_PX = 18;
export const TEXT_REACTION_MARKER_MAX_DRIFT_PX = 16;
export const TEXT_REACTION_MARKER_GUTTER_PX = 64;

const TOP_EMOJIS_WITH_OVERFLOW = 2;
const MARKER_PADDING_PX = 14;
const MARKER_GLYPH_PX = 18;
const MARKER_GLYPH_OVERLAP_PX = 5;
const MARKER_OVERFLOW_BASE_PX = 8;
const MARKER_OVERFLOW_DIGIT_PX = 7;

export interface TextReactionMarkerStack {
  emojis: readonly string[];
  overflow: number;
}

export type TextReactionMarkerPlacement = "above" | "below" | "beside";

export interface MarkerBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MarkerPoint {
  x: number;
  y: number;
}

export interface TextReactionMarkerPosition {
  placement: TextReactionMarkerPlacement;
  box: MarkerBox;
  tail: MarkerPoint;
}

type MarkerRect = Pick<DOMRectReadOnly, "left" | "top" | "right" | "bottom" | "width" | "height">;

interface PlaceMarkerOptions {
  rects: readonly MarkerRect[];
  obstacles: readonly MarkerBox[];
  origin: MarkerRect;
  bounds: MarkerRect;
  width: number;
  maxRight?: number;
}

interface MarkerCandidate {
  placement: TextReactionMarkerPlacement;
  box: MarkerBox;
  anchor: MarkerPoint;
}

const byReactorCount = Order.reverse(
  Order.mapInput(Number.Order, (row: TextReactionMarkerRow) => row.actors.length),
);

export const selectMarkerEmojis = (
  rows: readonly TextReactionMarkerRow[],
): TextReactionMarkerStack => {
  const ranked = Array.map(Array.sort(rows, byReactorCount), ({ emoji }) => emoji);

  if (ranked.length <= TEXT_REACTION_MARKER_MAX_EMOJIS) return { emojis: ranked, overflow: 0 };

  return {
    emojis: Array.take(ranked, TOP_EMOJIS_WITH_OVERFLOW),
    overflow: ranked.length - TOP_EMOJIS_WITH_OVERFLOW,
  };
};

export const markerReactionCount = (rows: readonly TextReactionMarkerRow[]) =>
  Number.sumAll(Array.map(rows, ({ actors }) => actors.length));

export const estimateMarkerWidth = ({ emojis, overflow }: TextReactionMarkerStack) =>
  MARKER_PADDING_PX +
  emojis.length * MARKER_GLYPH_PX -
  Math.max(0, emojis.length - 1) * MARKER_GLYPH_OVERLAP_PX +
  (overflow > 0 ? MARKER_OVERFLOW_BASE_PX + MARKER_OVERFLOW_DIGIT_PX * String(overflow).length : 0);

const clampedLeft = (center: number, width: number, bounds: MarkerRect) =>
  Math.min(Math.max(center - width / 2, bounds.left), Math.max(bounds.left, bounds.right - width));

const aboveCandidate = (rect: MarkerRect, bounds: MarkerRect, width: number): MarkerCandidate => ({
  placement: "above",
  anchor: { x: rect.right, y: rect.top },
  box: {
    left: clampedLeft(rect.right, width, bounds),
    top: rect.top - TEXT_REACTION_MARKER_GAP_PX - TEXT_REACTION_MARKER_HEIGHT_PX,
    width,
    height: TEXT_REACTION_MARKER_HEIGHT_PX,
  },
});

const belowCandidate = (rect: MarkerRect, bounds: MarkerRect, width: number): MarkerCandidate => ({
  placement: "below",
  anchor: { x: rect.right, y: rect.bottom },
  box: {
    left: clampedLeft(rect.right, width, bounds),
    top: rect.bottom + TEXT_REACTION_MARKER_GAP_PX,
    width,
    height: TEXT_REACTION_MARKER_HEIGHT_PX,
  },
});

const besideCandidate = (rect: MarkerRect, maxRight: number, width: number) => {
  const left = rect.right + TEXT_REACTION_MARKER_GAP_PX;
  const anchor = { x: rect.right, y: rect.top + rect.height / 2 };

  return Option.liftPredicate(
    {
      placement: "beside" as const,
      anchor,
      box: {
        left,
        top: anchor.y - TEXT_REACTION_MARKER_HEIGHT_PX / 2,
        width,
        height: TEXT_REACTION_MARKER_HEIGHT_PX,
      },
    },
    () => left + width <= maxRight,
  );
};

const overlapsBand = (box: MarkerBox, obstacle: MarkerBox) =>
  obstacle.top < box.top + box.height && obstacle.top + obstacle.height > box.top;

interface LineEndCandidateOptions {
  rect: MarkerRect;
  obstacles: readonly MarkerBox[];
  bounds: MarkerRect;
  maxRight: number;
  width: number;
}

const lineEndCandidate = ({
  rect,
  obstacles,
  bounds,
  maxRight,
  width,
}: LineEndCandidateOptions) => {
  const band = { left: bounds.left, top: rect.top, width: bounds.width, height: rect.height };
  const lineRight = Math.max(
    rect.right,
    ...Array.map(
      Array.filter(obstacles, (obstacle) => overlapsBand(band, obstacle)),
      (obstacle) => obstacle.left + obstacle.width,
    ),
  );
  const left = lineRight + TEXT_REACTION_MARKER_GAP_PX;
  const anchor = { x: lineRight, y: rect.top + rect.height / 2 };

  return Option.liftPredicate(
    {
      placement: "beside" as const,
      anchor,
      box: {
        left,
        top: anchor.y - TEXT_REACTION_MARKER_HEIGHT_PX / 2,
        width,
        height: TEXT_REACTION_MARKER_HEIGHT_PX,
      },
    },
    () => left + width <= maxRight,
  );
};

const overlapArea = (a: MarkerBox, b: MarkerBox) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

const collisionArea = (box: MarkerBox, obstacles: readonly MarkerBox[]) =>
  Number.sumAll(Array.map(obstacles, (obstacle) => overlapArea(box, obstacle)));

const SLIDE_CLEARANCE_PX = 2;

const keepsAnchor = ({ anchor, box }: MarkerCandidate) =>
  anchor.x >= box.left - TEXT_REACTION_MARKER_MAX_DRIFT_PX &&
  anchor.x <= box.left + box.width + TEXT_REACTION_MARKER_MAX_DRIFT_PX;

const withinBounds = ({ box }: MarkerCandidate, bounds: MarkerRect, maxRight: number) =>
  box.left >= bounds.left &&
  box.left + box.width <= maxRight &&
  box.top >= bounds.top - TEXT_REACTION_MARKER_GAP_PX &&
  box.top + box.height <= bounds.bottom + TEXT_REACTION_MARKER_GAP_PX;

const slidCandidates = (
  candidate: MarkerCandidate,
  obstacles: readonly MarkerBox[],
  bounds: MarkerRect,
  maxRight: number,
) =>
  pipe(
    Array.filter(obstacles, (obstacle) => overlapsBand(candidate.box, obstacle)),
    Array.flatMap((obstacle) => [
      obstacle.left + obstacle.width + SLIDE_CLEARANCE_PX,
      obstacle.left - SLIDE_CLEARANCE_PX - candidate.box.width,
    ]),
    Array.map((left): MarkerCandidate => ({ ...candidate, box: { ...candidate.box, left } })),
    Array.filter((slid) => keepsAnchor(slid) && withinBounds(slid, bounds, maxRight)),
  );

interface CandidatesOptions {
  rects: readonly MarkerRect[];
  obstacles: readonly MarkerBox[];
  bounds: MarkerRect;
  maxRight: number;
  width: number;
}

const candidates = ({ rects, obstacles, bounds, maxRight, width }: CandidatesOptions) => {
  const fragments = Array.filter(rects, (rect) => rect.width > 0);

  return pipe(
    Array.last(fragments),
    Option.map((last) => {
      const above = Array.map(Array.reverse(fragments), (rect) =>
        aboveCandidate(rect, bounds, width),
      );
      const below = belowCandidate(last, bounds, width);

      return [
        ...above,
        ...Array.flatMap(above, (candidate) =>
          slidCandidates(candidate, obstacles, bounds, maxRight),
        ),
        ...Option.toArray(besideCandidate(last, maxRight, width)),
        ...Option.toArray(lineEndCandidate({ rect: last, obstacles, bounds, maxRight, width })),
        below,
        ...slidCandidates(below, obstacles, bounds, maxRight),
      ];
    }),
    Option.getOrElse((): MarkerCandidate[] => []),
    Array.partition((candidate) => withinBounds(candidate, bounds, maxRight)),
    ([outside, inside]) => [
      ...inside,
      ...Array.filter(outside, (candidate) => candidate.placement === "above"),
    ],
  );
};

const clampTail = (value: number, extent: number, inset: number) => {
  const margin = Math.min(inset, extent / 2);

  return Math.min(Math.max(value, margin), extent - margin);
};

const toPosition = (
  { placement, box, anchor }: MarkerCandidate,
  origin: MarkerRect,
): TextReactionMarkerPosition => ({
  placement,
  box: { ...box, left: box.left - origin.left, top: box.top - origin.top },
  tail:
    placement === "beside"
      ? { x: 0, y: clampTail(anchor.y - box.top, box.height, box.height / 2) }
      : { x: clampTail(anchor.x - box.left, box.width, TEXT_REACTION_MARKER_TAIL_INSET_PX), y: 0 },
});

export const placeMarker = ({
  rects,
  obstacles,
  origin,
  bounds,
  width,
  maxRight = bounds.right,
}: PlaceMarkerOptions) => {
  const options = candidates({ rects, obstacles, bounds, maxRight, width });
  const byCollision = Order.mapInput(Number.Order, (candidate: MarkerCandidate) =>
    collisionArea(candidate.box, obstacles),
  );

  return pipe(
    Array.findFirst(options, (candidate) => collisionArea(candidate.box, obstacles) === 0),
    Option.orElse(() => Array.head(Array.sort(options, byCollision))),
    Option.map((candidate) => toPosition(candidate, origin)),
  );
};

export const markerClientBox = (box: MarkerBox, origin: MarkerRect): MarkerBox => ({
  ...box,
  left: box.left + origin.left,
  top: box.top + origin.top,
});

export const TEXT_REACTION_BUBBLE_HEIGHT_PX = 22;
export const TEXT_REACTION_BUBBLE_RADIUS_PX = 11;

const BUBBLE_TAIL_MIN_HALF_PX = 4;
const BUBBLE_TAIL_MAX_HALF_PX = 7;
const BUBBLE_TAIL_BESIDE_HALF_PX = 4;
const OUTLINE_INSET_PX = 0.5;

export interface BubbleOutlineOptions {
  width: number;
  placement: TextReactionMarkerPlacement;
  tailCenter: number;
}

interface BubbleTail {
  half: number;
  depth: number;
}

const bubbleTail = (width: number, placement: TextReactionMarkerPlacement): BubbleTail => {
  if (placement === "beside") {
    return { half: BUBBLE_TAIL_BESIDE_HALF_PX, depth: BUBBLE_TAIL_BESIDE_HALF_PX + 1 };
  }

  const half = Math.min(
    BUBBLE_TAIL_MAX_HALF_PX,
    Math.max(BUBBLE_TAIL_MIN_HALF_PX, (width - TEXT_REACTION_BUBBLE_RADIUS_PX * 2) / 2),
  );

  return { half, depth: half + 1 };
};

const px = (value: number) => String(Math.round(value * 100) / 100);

export const bubbleOutlinePath = ({ width, placement, tailCenter }: BubbleOutlineOptions) => {
  const height = TEXT_REACTION_BUBBLE_HEIGHT_PX;
  const radius = TEXT_REACTION_BUBBLE_RADIUS_PX;
  const r = radius - OUTLINE_INSET_PX;
  const top = OUTLINE_INSET_PX;
  const bottom = height - OUTLINE_INSET_PX;
  const { half, depth } = bubbleTail(width, placement);
  const rightArc = `A${px(r)} ${px(r)} 0 0 1 ${px(width - radius)} ${px(bottom)}`; // i18n-ignore: SVG path data
  const leftArc = `A${px(r)} ${px(r)} 0 0 1 ${px(radius)} ${px(top)}`; // i18n-ignore: SVG path data
  const center = Math.min(Math.max(tailCenter, radius + half), width - radius - half);

  if (placement === "above") {
    return `M${px(radius)} ${px(top)}H${px(width - radius)}${rightArc}H${px(center + half)}L${px(center)} ${px(bottom + depth)}L${px(center - half)} ${px(bottom)}H${px(radius)}${leftArc}Z`; // i18n-ignore: SVG path data
  }

  if (placement === "below") {
    return `M${px(radius)} ${px(top)}H${px(center - half)}L${px(center)} ${px(top - depth)}L${px(center + half)} ${px(top)}H${px(width - radius)}${rightArc}H${px(radius)}${leftArc}Z`; // i18n-ignore: SVG path data
  }

  const notchX = radius - Math.sqrt(r * r - half * half);

  return `M${px(radius)} ${px(top)}H${px(width - radius)}${rightArc}H${px(radius)}A${px(r)} ${px(r)} 0 0 1 ${px(notchX)} ${px(radius + half)}L${px(OUTLINE_INSET_PX - depth)} ${px(radius)}L${px(notchX)} ${px(radius - half)}${leftArc}Z`; // i18n-ignore: SVG path data
};
