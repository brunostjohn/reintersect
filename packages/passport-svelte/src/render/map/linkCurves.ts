import type { Point } from "#geometry/types.ts";
import type { MapPaint } from "./types";
import { TAU } from "#model/constants.ts";
import { lerp } from "./curves";

const FACE_GAP_PX = 3;

const MIN_REACH_PX = 2;

const BEND = 0.2;

const MIN_DISC_PX = 0.1;

const CULL_PAD_PX = 24;

export interface CurveOptions {
  readonly origin: Point;
  readonly end: Point;
  readonly faceR: number;
  readonly progress: number;
}

export interface Curve {
  readonly x0: number;
  readonly y0: number;
  readonly cx: number;
  readonly cy: number;
  readonly x1: number;
  readonly y1: number;
}

export interface Disc {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export const curveOf = ({ origin, end, faceR, progress }: CurveOptions) => {
  const dx = end.x - origin.x;
  const dy = end.y - origin.y;
  const length = Math.hypot(dx, dy);

  if (length < faceR + MIN_REACH_PX) return null;

  const ux = dx / length;
  const uy = dy / length;
  const x0 = origin.x + ux * (faceR + FACE_GAP_PX);
  const y0 = origin.y + uy * (faceR + FACE_GAP_PX);
  const bend = BEND * length;
  const mx = (x0 + end.x) / 2 - uy * bend;
  const my = (y0 + end.y) / 2 + ux * bend;
  const cx = lerp({ from: x0, to: mx, t: progress });
  const cy = lerp({ from: y0, to: my, t: progress });

  return {
    x0,
    y0,
    cx,
    cy,
    x1: lerp({ from: cx, to: lerp({ from: mx, to: end.x, t: progress }), t: progress }),
    y1: lerp({ from: cy, to: lerp({ from: my, to: end.y, t: progress }), t: progress }),
  };
};

export const offScreen = ({ viewport }: MapPaint, { x0, y0, cx, cy, x1, y1 }: Curve) =>
  Math.max(x0, cx, x1) < -CULL_PAD_PX ||
  Math.max(y0, cy, y1) < -CULL_PAD_PX ||
  Math.min(x0, cx, x1) > viewport.width + CULL_PAD_PX ||
  Math.min(y0, cy, y1) > viewport.height + CULL_PAD_PX;

export const traceCurve = (ctx: CanvasRenderingContext2D, { x0, y0, cx, cy, x1, y1 }: Curve) => {
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
};

export const traceDisc = (ctx: CanvasRenderingContext2D, { x, y, r }: Disc) => {
  const radius = Math.max(MIN_DISC_PX, r);

  ctx.moveTo(x + radius, y);
  ctx.arc(x, y, radius, 0, TAU);
};
