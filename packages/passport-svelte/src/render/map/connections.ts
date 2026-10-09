import type { Point } from "#geometry/types.ts";
import type { MapPaint } from "./types";
import { Array, Option } from "effect";
import { TAU } from "#model/constants.ts";
import { GROW_MS } from "#model/intro.ts";
import { easeOutCubic, lerp, smoothstep } from "./curves";

const FACE_GAP_PX = 3;

const MIN_REACH_PX = 2;

const BEND = 0.2;

const FLASH_MS = 1100;

const SETTLED_MS = GROW_MS + FLASH_MS;

const RIPPLE_MS = 520;

const REST_ALPHA = { dark: 0.2, light: 0.14 } as const;

const ZOOM_FADE = 0.65;

const FLASH_ALPHA = 0.65;

const FOCUS_ALPHA = 0.9;

const DIM_ALPHA = 0.35;

const FOCUS_WIDTH = 2.2;

const REST_WIDTH = 0.8;

const FLASH_WIDTH = 1.4;

const HEAD_PX = 2.4;

const RIPPLE_ALPHA = 0.5;

const RIPPLE_LINE_PX = 1.2;

const RIPPLE_FROM_PX = 4;

const RIPPLE_GROWTH_PX = 16;

const WIDTH_BUCKET_PX = 0.05;

const MIN_DISC_PX = 0.1;

interface ConnectionsDraw {
  readonly target: (index: number) => Point;
}

interface CurveOptions {
  readonly origin: Point;
  readonly end: Point;
  readonly faceR: number;
  readonly progress: number;
}

interface Curve {
  readonly x0: number;
  readonly y0: number;
  readonly cx: number;
  readonly cy: number;
  readonly x1: number;
  readonly y1: number;
}

interface Disc {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

const curveOf = ({ origin, end, faceR, progress }: CurveOptions) => {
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

const traceCurve = (ctx: CanvasRenderingContext2D, { x0, y0, cx, cy, x1, y1 }: Curve) => {
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
};

const traceDisc = (ctx: CanvasRenderingContext2D, { x, y, r }: Disc) => {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(MIN_DISC_PX, r), 0, TAU);
};

const salienceWidth = (salience: number) => 0.7 + 0.6 * Math.sqrt(salience);

const widthBucket = (salience: number) =>
  Math.round((REST_WIDTH * salienceWidth(salience)) / WIDTH_BUCKET_PX);

interface ConnectionStyle {
  readonly origin: Point;
  readonly restAlpha: number;
  readonly dimmed: number;
}

interface LandingStroke {
  readonly style: ConnectionStyle;
  readonly index: number;
  readonly since: number;
  readonly end: Point;
}

const strokeLanding = (paint: MapPaint, { style, index, since, end }: LandingStroke) => {
  const { ctx, scene, frame, faceR } = paint;
  const { shown, amount } = frame.focus;
  const progress = easeOutCubic(since / GROW_MS);
  const curve = curveOf({ origin: style.origin, end, faceR, progress });

  if (curve === null) return;

  const flash = 1 - smoothstep({ from: GROW_MS, to: SETTLED_MS, x: since });
  const glow = lerp({ from: style.restAlpha, to: FLASH_ALPHA, t: flash });
  const focused = index === shown;
  const focusWidth = focused ? lerp({ from: 1, to: FOCUS_WIDTH, t: amount }) : 1;

  ctx.globalAlpha = focused
    ? lerp({ from: glow, to: FOCUS_ALPHA, t: amount })
    : glow * style.dimmed;
  ctx.lineWidth =
    focusWidth *
    lerp({ from: REST_WIDTH, to: FLASH_WIDTH, t: flash }) *
    salienceWidth(scene.salience[index]);
  ctx.beginPath();
  traceCurve(ctx, curve);
  ctx.stroke();

  if (progress < 1) {
    ctx.globalAlpha = 1;
    traceDisc(ctx, { x: curve.x1, y: curve.y1, r: HEAD_PX });
    ctx.fill();
  }

  const ripple = (since - GROW_MS) / RIPPLE_MS;

  if (ripple > 0 && ripple < 1) {
    ctx.globalAlpha = RIPPLE_ALPHA * (1 - ripple);
    ctx.lineWidth = RIPPLE_LINE_PX;
    traceDisc(ctx, { ...end, r: RIPPLE_FROM_PX + RIPPLE_GROWTH_PX * easeOutCubic(ripple) });
    ctx.stroke();
  }
};

export const drawConnections = (paint: MapPaint, { target }: ConnectionsDraw) => {
  const { ctx, scene, theme, frame, faceR } = paint;
  const { mine, landAtMs } = scene.world;
  const { shown, amount } = frame.focus;
  const zoomFade = 1 - ZOOM_FADE * smoothstep({ from: 2, to: 6, x: frame.view.z });
  const style = {
    origin: { x: paint.sx(0), y: paint.sy(0) },
    restAlpha: REST_ALPHA[paint.dark ? "dark" : "light"] * zoomFade,
    dimmed: shown === null ? 1 : lerp({ from: 1, to: DIM_ALPHA, t: amount }),
  };
  const sinceOf = (index: number) => frame.introMs - landAtMs[index];
  const settled = (index: number) => sinceOf(index) >= SETTLED_MS && index !== shown;

  const resting = Array.filterMap(mine, (index) =>
    Option.fromNullable(
      settled(index)
        ? curveOf({ origin: style.origin, end: target(index), faceR, progress: 1 })
        : null,
    ).pipe(Option.map((curve) => ({ curve, bucket: widthBucket(scene.salience[index]) }))),
  );

  ctx.lineCap = "round";
  ctx.strokeStyle = theme.yours;
  ctx.fillStyle = theme.yours;
  ctx.globalAlpha = style.restAlpha * style.dimmed;

  for (const group of Object.values(Array.groupBy(resting, ({ bucket }) => String(bucket)))) {
    ctx.lineWidth = group[0].bucket * WIDTH_BUCKET_PX;
    ctx.beginPath();

    for (const { curve } of group) traceCurve(ctx, curve);

    ctx.stroke();
  }

  for (const index of mine) {
    const since = sinceOf(index);

    if (since > 0 && !settled(index))
      strokeLanding(paint, { style, index, since, end: target(index) });
  }

  ctx.globalAlpha = 1;
};
