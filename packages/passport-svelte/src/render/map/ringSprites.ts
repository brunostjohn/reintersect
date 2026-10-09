import type {
  MapPaint,
  PaintSurface,
  PaintSurfaceFactory,
  RingDepthDraw,
  RingSprites,
} from "./types";
import { Array, Option } from "effect";
import { INTRO_END_MS } from "#model/intro.ts";
import { clampUnit } from "./curves";
import { RING_HAIRLINE_PX, RING_RADIUS, ringArcWidth, settledCounts, strokeRing } from "./ring";

const RING_BLURS = [0, 2, 4, 7] as const;

const SPRITE_PAD = 39;

const BLURRED_RESOLUTION = 0.5;

const SHARP_ARC_ZOOM_CAP = 2.2;

const FOCUS_INNER = 0.16;

const FOCUS_OUTER = 0.5;

const MIN_ALPHA = 0.01;

type LayerKind = "soft" | "sharp";

const MASK_STOPS: Readonly<Record<LayerKind, readonly [string, string]>> = {
  soft: ["rgba(0,0,0,0)", "rgba(0,0,0,1)"],
  sharp: ["rgba(0,0,0,1)", "rgba(0,0,0,0)"],
};

const LAYER_RESOLUTION: Readonly<Record<LayerKind, number>> = { soft: 0.5, sharp: 1 };

interface RingLevel {
  readonly blur: number;
  readonly image: CanvasImageSource;
}

interface DepthLayers {
  readonly width: number;
  readonly height: number;
  readonly soft: PaintSurface;
  readonly sharp: PaintSurface;
}

interface SpriteSlot {
  key: string;
  fit: number;
  levels: readonly RingLevel[];
  layers: DepthLayers | null;
}

interface LayerPaint {
  readonly paint: MapPaint;
  readonly layers: DepthLayers;
  readonly kind: LayerKind;
  readonly alpha: number;
  readonly draw: (g: CanvasRenderingContext2D) => void;
}

interface RingSpritesOptions {
  readonly createSurface: PaintSurfaceFactory;
}

const spriteKey = (paint: MapPaint) =>
  `${paint.dark ? "dark" : "light"}|${paint.frame.fit}|${paint.dpr}`;

const spriteHalf = (fit: number) => RING_RADIUS * fit + SPRITE_PAD;

const pickLevels = (levels: readonly RingLevel[], need: number) => {
  const near = Option.getOrElse(
    Array.findLast(levels, (level) => level.blur <= need),
    () => levels[0],
  );
  const far = levels.find((level) => level.blur >= need) ?? levels[levels.length - 1];
  const mix = far.blur === near.blur ? 0 : clampUnit((need - near.blur) / (far.blur - near.blur));

  return { near, far, mix };
};

const ringMeetsFocus = (paint: MapPaint) => {
  const { width, height } = paint.viewport;
  const apart = Math.hypot(paint.sx(0) - paint.cx, paint.sy(0) - paint.cy);
  const halfArc = (ringArcWidth(1) * SHARP_ARC_ZOOM_CAP) / 2 + RING_HAIRLINE_PX;

  return (
    Math.abs(apart - RING_RADIUS * paint.scale) <= Math.min(width, height) * FOCUS_OUTER + halfArc
  );
};

const paintLayer = ({ paint, layers, kind, alpha, draw }: LayerPaint) => {
  const { ctx: g, canvas } = layers[kind];
  const { cx, cy } = paint;
  const { width, height } = paint.viewport;
  const reach = Math.min(width, height);
  const [inner, outer] = MASK_STOPS[kind];
  const scale = paint.backingDpr * LAYER_RESOLUTION[kind];

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  draw(g);

  const mask = g.createRadialGradient(cx, cy, reach * FOCUS_INNER, cx, cy, reach * FOCUS_OUTER);

  mask.addColorStop(0, inner);
  mask.addColorStop(1, outer);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "destination-in";
  g.fillStyle = mask;
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = "source-over";

  paint.ctx.globalAlpha = alpha;
  paint.ctx.drawImage(canvas, 0, 0, width, height);
};

export const createRingSprites = ({ createSurface }: RingSpritesOptions): RingSprites => {
  const slot: SpriteSlot = { key: "", fit: 1, levels: [], layers: null };

  const buildLevel = (paint: MapPaint, blur: number) => {
    const { fit } = paint.frame;
    const resolution = blur === 0 ? paint.dpr : paint.dpr * BLURRED_RESOLUTION;
    const half = spriteHalf(fit);
    const side = Math.ceil(2 * half * resolution);
    const surface = createSurface(side, side);

    if (surface === null) return null;

    const g = surface.ctx;
    const shift = blur === 0 ? 0 : side;

    g.setTransform(resolution, 0, 0, resolution, shift, shift);

    if (shift > 0) {
      g.shadowBlur = 2 * blur * resolution;
      g.shadowOffsetX = -shift;
      g.shadowOffsetY = -shift;
    }

    strokeRing(g, {
      world: paint.scene.world,
      theme: paint.theme,
      cx: half,
      cy: half,
      radius: RING_RADIUS * fit,
      counts: settledCounts(paint.scene.world),
      hairlinePx: RING_HAIRLINE_PX,
      arcZoom: 1,
      sweep: 1,
      shadowed: shift > 0,
      alpha: 1,
    });

    return { blur, image: surface.canvas };
  };

  const layersFor = (paint: MapPaint) => {
    const width = Math.max(1, Math.round(paint.viewport.width * paint.backingDpr));
    const height = Math.max(1, Math.round(paint.viewport.height * paint.backingDpr));

    if (slot.layers?.width === width && slot.layers.height === height) return slot.layers;

    const soft = createSurface(
      Math.max(1, Math.round(width * LAYER_RESOLUTION.soft)),
      Math.max(1, Math.round(height * LAYER_RESOLUTION.soft)),
    );
    const sharp = createSurface(width, height);

    slot.layers = soft === null || sharp === null ? null : { width, height, soft, sharp };

    return slot.layers;
  };

  const pump = (paint: MapPaint) => {
    if (paint.frame.introMs < INTRO_END_MS) return false;

    const key = spriteKey(paint);

    if (slot.key !== key) {
      slot.key = key;
      slot.fit = paint.frame.fit;
      slot.levels = [];
    }

    if (slot.levels.length >= RING_BLURS.length) return false;

    const level = buildLevel(paint, RING_BLURS[slot.levels.length]);

    if (level === null) return false;

    slot.levels = [...slot.levels, level];

    return slot.levels.length < RING_BLURS.length;
  };

  const draw = (paint: MapPaint, { softAlpha, sharpAlpha, blurPx }: RingDepthDraw) => {
    if (slot.levels.length === 0) return false;

    const layers = layersFor(paint);

    if (layers === null) return false;

    const zoom = paint.scale / slot.fit;
    const { near, far, mix } = pickLevels(slot.levels, blurPx / zoom);
    const half = spriteHalf(slot.fit) * zoom;
    const x = paint.sx(0) - half;
    const y = paint.sy(0) - half;

    if (softAlpha > MIN_ALPHA) {
      paintLayer({
        paint,
        layers,
        kind: "soft",
        alpha: softAlpha,
        draw: (g) => {
          if (1 - mix > MIN_ALPHA) {
            g.globalAlpha = 1 - mix;
            g.drawImage(near.image, x, y, 2 * half, 2 * half);
          }

          if (mix > MIN_ALPHA) {
            g.globalAlpha = mix;
            g.drawImage(far.image, x, y, 2 * half, 2 * half);
          }

          g.globalAlpha = 1;
        },
      });
    }

    if (sharpAlpha > MIN_ALPHA && ringMeetsFocus(paint)) {
      paintLayer({
        paint,
        layers,
        kind: "sharp",
        alpha: sharpAlpha,
        draw: (g) =>
          strokeRing(g, {
            world: paint.scene.world,
            theme: paint.theme,
            cx: paint.sx(0),
            cy: paint.sy(0),
            radius: RING_RADIUS * paint.scale,
            counts: settledCounts(paint.scene.world),
            hairlinePx: RING_HAIRLINE_PX,
            arcZoom: Math.min(paint.frame.view.z, SHARP_ARC_ZOOM_CAP),
            sweep: 1,
            shadowed: false,
            alpha: 1,
            emphasis: paint.frame.look.ringEmphasis,
          }),
      });
    }

    paint.ctx.globalAlpha = 1;

    return true;
  };

  const clear = () => {
    slot.key = "";
    slot.levels = [];
    slot.layers = null;
  };

  return { pump, draw, clear };
};
