import type { MapTheme } from "#render/theme.ts";
import type { PassportScene, SceneWorld } from "#types.ts";
import type { MapPaint } from "./types";
import { arrival } from "#model/intro.ts";
import { lerp } from "./curves";

export const RING_RADIUS = 1.08;

export const RING_HAIRLINE_PX = 1.5;

const LIVE_HAIRLINE_ZOOM_CAP = 3;

export const RING_INSET = 0.012;

const ARC_BASE_PX = 2;

const ARC_SHARE_PX = 26;

const MIN_ALPHA = 0.01;

interface RingStroke {
  readonly world: SceneWorld;
  readonly theme: MapTheme;
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  readonly counts: ArrayLike<number>;
  readonly hairlinePx: number;
  readonly arcZoom: number;
  readonly sweep: number;
  readonly shadowed: boolean;
  readonly alpha: number;
  readonly emphasis?: ArrayLike<number>;
}

interface ArcStroke {
  readonly color: string;
  readonly width: number;
  readonly from: number;
  readonly to: number;
}

interface RingDraw {
  readonly counts: ArrayLike<number>;
  readonly alpha: number;
  readonly sweep: number;
}

export const ringArcWidth = (share: number) => ARC_BASE_PX + ARC_SHARE_PX * share;

const RING_REACH_PX = ARC_BASE_PX + ARC_SHARE_PX + 39;

export const ringOnScreen = ({ sx, sy, scale, viewport, frame }: MapPaint) => {
  const cx = sx(0);
  const cy = sy(0);
  const radius = RING_RADIUS * scale;
  const reach = RING_REACH_PX * Math.max(1, frame.view.z);
  const { width, height } = viewport;
  const near = Math.hypot(
    Math.min(width, Math.max(0, cx)) - cx,
    Math.min(height, Math.max(0, cy)) - cy,
  );
  const far = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));

  return near <= radius + reach && far >= radius - reach;
};

export const ringCounts = (scene: PassportScene, introMs: number) => {
  const { territories, mine, landAtMs } = scene.world;
  const slots = new Map(territories.map((territory, slot) => [territory.id, slot]));
  const counts = new Float32Array(territories.length);

  for (const index of mine) {
    const slot = slots.get(scene.territory[index]);

    if (slot !== undefined) counts[slot] += arrival(landAtMs[index], introMs);
  }

  return counts;
};

export const settledCounts = (world: SceneWorld) =>
  world.territories.map((territory) => territory.mine);

export const strokeRing = (g: CanvasRenderingContext2D, stroke: RingStroke) => {
  const { world, theme, cx, cy, radius, counts } = stroke;
  const strokeArc = ({ color, width, from, to }: ArcStroke) => {
    if (stroke.shadowed) g.shadowColor = color;

    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(cx, cy, radius, from, to);
    g.stroke();
  };

  g.lineCap = "butt";

  for (const [slot, territory] of world.territories.entries()) {
    const from = territory.start + RING_INSET;
    const to = territory.end - RING_INSET;
    const share = counts[slot] / world.maxMine;

    g.globalAlpha = stroke.alpha * (stroke.emphasis?.[slot] ?? 1);
    strokeArc({
      color: theme.hairline,
      width: stroke.hairlinePx,
      from,
      to: lerp({ from, to, t: stroke.sweep }),
    });

    if (share <= 0) continue;

    strokeArc({ color: theme.yours, width: ringArcWidth(share) * stroke.arcZoom, from, to });
  }
};

export const drawRing = (paint: MapPaint, { counts, alpha, sweep }: RingDraw) => {
  if (alpha < MIN_ALPHA) return;

  const { ctx, scene, theme, frame } = paint;
  const { z } = frame.view;

  ctx.save();
  strokeRing(ctx, {
    world: scene.world,
    theme,
    cx: paint.sx(0),
    cy: paint.sy(0),
    radius: RING_RADIUS * paint.scale,
    counts,
    hairlinePx: RING_HAIRLINE_PX * Math.min(z, LIVE_HAIRLINE_ZOOM_CAP),
    arcZoom: z,
    sweep,
    shadowed: false,
    alpha,
    emphasis: frame.look.ringEmphasis,
  });
  ctx.restore();
};
