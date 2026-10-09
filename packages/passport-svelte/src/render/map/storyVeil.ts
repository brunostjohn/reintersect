import type { MapPaint } from "./types";
import { lerp } from "./curves";

const MIN_VEIL_ALPHA = 0.01;

const BEND = 0.12;

interface VeilOptions {
  readonly alpha: number;
  readonly keep?: (ctx: CanvasRenderingContext2D) => void;
}

export const veil = ({ ctx, theme, viewport }: MapPaint, { alpha, keep }: VeilOptions) => {
  if (alpha < MIN_VEIL_ALPHA) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = theme.ground;
  ctx.beginPath();
  ctx.rect(0, 0, viewport.width, viewport.height);
  keep?.(ctx);
  ctx.fill("evenodd");
  ctx.restore();
};

interface CurveOptions {
  readonly x0: number;
  readonly y0: number;
  readonly x2: number;
  readonly y2: number;
  readonly grow: number;
}

export const curve = (ctx: CanvasRenderingContext2D, { x0, y0, x2, y2, grow }: CurveOptions) => {
  const dx = x2 - x0;
  const dy = y2 - y0;
  const length = Math.hypot(dx, dy) || 1;
  const x1 = (x0 + x2) / 2 - (dy / length) * BEND * length;
  const y1 = (y0 + y2) / 2 + (dx / length) * BEND * length;
  const qx1 = lerp({ from: x0, to: x1, t: grow });
  const qy1 = lerp({ from: y0, to: y1, t: grow });

  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(
    qx1,
    qy1,
    lerp({ from: qx1, to: lerp({ from: x1, to: x2, t: grow }), t: grow }),
    lerp({ from: qy1, to: lerp({ from: y1, to: y2, t: grow }), t: grow }),
  );
  ctx.stroke();
};
