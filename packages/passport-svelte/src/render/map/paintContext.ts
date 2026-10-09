import type { MapFrame } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import type { MapPaint, MapPaintEnv, PaintSurfaceFactory } from "./types";
import { Order } from "effect";
import { INTRO_END_MS } from "#model/intro.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";

const FACE_SHARE = 0.15;

const faceRadius = Order.clamp(Order.number)({ minimum: 28, maximum: 64 });

const SELECT_MS = 120;

const SELECT_ZOOM_JUMP = 0.03;

const SELECT_INTRO_TAIL_MS = 500;

const WIDTH_CACHE_LIMIT = 4000;

type MeasureText = (text: string, font: string) => number;

interface MapPaintOptions {
  readonly ctx: CanvasRenderingContext2D;
  readonly scene: PassportScene;
  readonly frame: MapFrame;
  readonly env: MapPaintEnv;
  readonly textWidth: MeasureText;
  readonly createSurface: PaintSurfaceFactory;
}

export const mapPaintOf = ({
  ctx,
  scene,
  frame,
  env,
  textWidth,
  createSurface,
}: MapPaintOptions): MapPaint => {
  const { view, look } = frame;
  const { width, height } = env.viewport;
  const scale = frame.fit * view.z;
  const cx = width / 2 + look.offsetX;
  const cy = height / 2 + look.offsetY;

  return {
    ctx,
    scene,
    theme: PASSPORT_THEMES[env.theme],
    dark: env.theme === "dark",
    frame,
    viewport: env.viewport,
    dpr: env.dpr,
    backingDpr: env.backingDpr,
    scale,
    faceR: faceRadius(FACE_SHARE * scale),
    reducedMotion: env.reducedMotion,
    cx,
    cy,
    sx: (x) => cx + (x - view.x) * scale,
    sy: (y) => cy + (y - view.y) * scale,
    textWidth,
    createSurface,
  };
};

export const cachedTextWidth = (measure: MeasureText): MeasureText => {
  const widths = new Map<string, number>();

  return (text, font) => {
    const key = `${font}|${text}`;
    const known = widths.get(key);

    if (known !== undefined) return known;

    const width = measure(text, font);

    if (widths.size > WIDTH_CACHE_LIMIT) widths.clear();

    widths.set(key, width);

    return width;
  };
};

export const documentSurfaces =
  (ctx: CanvasRenderingContext2D): PaintSurfaceFactory =>
  (width, height) => {
    const canvas = ctx.canvas.ownerDocument.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    const surface = canvas.getContext("2d");

    return surface === null ? null : { canvas, ctx: surface };
  };

interface CadenceSlot {
  pickedAtMs: number;
  pickedZ: number;
  dirty: boolean;
}

export const createLabelCadence = () => {
  const slot: CadenceSlot = { pickedAtMs: Number.NEGATIVE_INFINITY, pickedZ: 1, dirty: true };

  return {
    markDirty: () => {
      slot.dirty = true;
    },
    pending: () => slot.dirty,
    select: ({ nowMs, introMs, moved, view }: MapFrame) => {
      if (moved) slot.dirty = true;

      const jumped = Math.abs(Math.log(view.z / slot.pickedZ)) > SELECT_ZOOM_JUMP;
      const due = nowMs - slot.pickedAtMs > SELECT_MS || jumped;
      const wanted = slot.dirty || introMs < INTRO_END_MS + SELECT_INTRO_TAIL_MS;

      if (!(due && wanted)) return false;

      slot.pickedAtMs = nowMs;
      slot.pickedZ = view.z;
      slot.dirty = false;

      return true;
    },
  };
};
