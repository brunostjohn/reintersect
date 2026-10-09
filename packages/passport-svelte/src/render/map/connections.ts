import type { Point } from "#geometry/types.ts";
import type { KeyedRun } from "./keyedRuns";
import type { Curve, Disc } from "./linkCurves";
import type { LodFrame, MapPaint } from "./types";
import { GROW_MS } from "#model/intro.ts";
import { easeOutCubic, lerp, smoothstep } from "./curves";
import { ALPHA_STEPS, alphaStep, type createKeyedRuns, runItem } from "./keyedRuns";
import { curveOf, offScreen, traceCurve, traceDisc } from "./linkCurves";
import { bundleWidth } from "./lod";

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

const WIDTH_BUCKETS = 1024;

const MIN_LINK_SHOW = 0.01;

interface ConnectionsDraw {
  readonly target: (index: number) => Point;
  readonly lod: LodFrame;
  readonly runs: ReturnType<typeof createKeyedRuns>;
}

interface ConnectionStyle {
  readonly origin: Point;
  readonly restAlpha: number;
  readonly dimmed: number;
}

interface Link {
  readonly curve: Curve;
  readonly alpha: number;
  readonly width: number;
  readonly head: Disc | null;
  readonly ripple: (Disc & { readonly alpha: number }) | null;
}

interface LinkOptions {
  readonly style: ConnectionStyle;
  readonly index: number;
  readonly since: number;
  readonly end: Point;
  readonly lod: LodFrame;
}

const salienceWidth = (salience: number) => 0.7 + 0.6 * Math.sqrt(salience);

const linkOf = (paint: MapPaint, { style, index, since, end, lod }: LinkOptions) => {
  const { scene, frame, faceR } = paint;
  const { shown, amount } = frame.focus;
  const progress = easeOutCubic(since / GROW_MS);
  const curve = curveOf({ origin: style.origin, end, faceR, progress });

  if (curve === null || offScreen(paint, curve)) return null;

  const show = lod.linkShow[index];
  const flash = 1 - smoothstep({ from: GROW_MS, to: SETTLED_MS, x: since });
  const glow = lerp({ from: style.restAlpha, to: FLASH_ALPHA, t: flash });
  const focused = index === shown;
  const ripple = (since - GROW_MS) / RIPPLE_MS;

  return {
    curve,
    alpha:
      show * (focused ? lerp({ from: glow, to: FOCUS_ALPHA, t: amount }) : glow * style.dimmed),
    width:
      (focused ? lerp({ from: 1, to: FOCUS_WIDTH, t: amount }) : 1) *
      lerp({ from: REST_WIDTH, to: FLASH_WIDTH, t: flash }) *
      salienceWidth(scene.salience[index]) *
      bundleWidth(lod.linkWeight[index]),
    head: progress < 1 ? { x: curve.x1, y: curve.y1, r: HEAD_PX } : null,
    ripple:
      ripple > 0 && ripple < 1
        ? {
            ...end,
            r: RIPPLE_FROM_PX + RIPPLE_GROWTH_PX * easeOutCubic(ripple),
            alpha: show * RIPPLE_ALPHA * (1 - ripple),
          }
        : null,
  };
};

const strokeKey = ({ alpha, width }: Link) =>
  alphaStep(alpha) * WIDTH_BUCKETS +
  Math.min(WIDTH_BUCKETS - 1, Math.round(width / WIDTH_BUCKET_PX));

interface RunStroke {
  readonly ctx: CanvasRenderingContext2D;
  readonly links: readonly Link[];
  readonly run: KeyedRun;
}

const strokeRun = ({ ctx, links, run }: RunStroke) => {
  ctx.globalAlpha = Math.floor(run.key / WIDTH_BUCKETS) / ALPHA_STEPS;
  ctx.lineWidth = (run.key % WIDTH_BUCKETS) * WIDTH_BUCKET_PX;
  ctx.beginPath();

  for (const item of run.items) traceCurve(ctx, links[runItem(item)].curve);

  ctx.stroke();
};

const strokeLink = (ctx: CanvasRenderingContext2D, { curve, alpha, width }: Link) => {
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.beginPath();
  traceCurve(ctx, curve);
  ctx.stroke();
};

interface RipplesStroke {
  readonly ctx: CanvasRenderingContext2D;
  readonly links: readonly Link[];
  readonly runs: ConnectionsDraw["runs"];
}

const strokeRipples = ({ ctx, links, runs }: RipplesStroke) => {
  for (const [at, { ripple }] of links.entries()) {
    if (ripple !== null && ripple.alpha > 0) runs.add(alphaStep(ripple.alpha), at);
  }

  ctx.lineWidth = RIPPLE_LINE_PX;

  for (const { key, items } of runs.drain()) {
    ctx.globalAlpha = key / ALPHA_STEPS;
    ctx.beginPath();

    for (const item of items) {
      const { ripple } = links[runItem(item)];

      if (ripple !== null) traceDisc(ctx, ripple);
    }

    ctx.stroke();
  }
};

const fillHeads = (paint: MapPaint, links: readonly Link[]) => {
  const heads = links.flatMap(({ head }) => (head === null ? [] : [head]));

  if (heads.length === 0) return;

  paint.ctx.globalAlpha = 1;
  paint.ctx.beginPath();

  for (const head of heads) traceDisc(paint.ctx, head);

  paint.ctx.fill();
};

export const drawConnections = (paint: MapPaint, { target, lod, runs }: ConnectionsDraw) => {
  const { ctx, scene, theme, frame } = paint;
  const { mine, landAtMs } = scene.world;
  const { shown, amount } = frame.focus;
  const zoomFade = 1 - ZOOM_FADE * smoothstep({ from: 2, to: 6, x: frame.view.z });
  const style = {
    origin: { x: paint.sx(0), y: paint.sy(0) },
    restAlpha: REST_ALPHA[paint.dark ? "dark" : "light"] * zoomFade,
    dimmed: shown === null ? 1 : lerp({ from: 1, to: DIM_ALPHA, t: amount }),
  };
  const links: Link[] = [];
  const focused: Link[] = [];

  for (const index of mine) {
    const since = frame.introMs - landAtMs[index];

    if (since <= 0 || lod.linkShow[index] < MIN_LINK_SHOW) continue;

    const link = linkOf(paint, { style, index, since, end: target(index), lod });

    if (link === null || link.alpha <= 0) continue;
    if (index === shown) {
      focused.push(link);
      continue;
    }

    runs.add(strokeKey(link), links.length);
    links.push(link);
  }

  ctx.lineCap = "round";
  ctx.strokeStyle = theme.yours;
  ctx.fillStyle = theme.yours;

  for (const run of runs.drain()) strokeRun({ ctx, links, run });
  for (const link of focused) strokeLink(ctx, link);

  const drawn = [...links, ...focused];

  strokeRipples({ ctx, links: drawn, runs });
  fillHeads(paint, drawn);
  ctx.globalAlpha = 1;
};
