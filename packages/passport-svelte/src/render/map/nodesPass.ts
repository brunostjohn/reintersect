import type { MapFocusFrame } from "#render/frame.ts";
import type { LabelStore, MapPaint, MapVisibleNode } from "./types";
import { BAND_CIRCLES, BAND_MINE, NODE_TYPES, PERSON_TYPE_INDEX } from "#model/constants.ts";
import { arrival } from "#model/intro.ts";
import { EASE_OUT, lerp } from "./curves";
import { dotRadius, morphPath, morphProgress, nodeRadius, shapeOf } from "./morph";

interface InnerDot {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

interface NodeBatch {
  band: number;
  alpha: number;
  size: number;
  readonly c: number;
  readonly dots: InnerDot[];
}

interface AddToBatchOptions {
  readonly paint: MapPaint;
  readonly batch: NodeBatch;
  readonly band: number;
  readonly alpha: number;
  readonly type: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

interface DrawNodesOptions {
  readonly labels: LabelStore;
}

const TYPE_SHAPES = NODE_TYPES.map(shapeOf);

const ON_SCREEN_PAD_PX = 40;

const MIN_NODE_ALPHA = 0.02;

const DIMMED_ALPHA = 0.28;

const ARRIVING_SCALE = 0.6;

const CIRCLES_STROKE_PX = 1.1;

const INNER_DOT_SCALE = 0.36;

const INNER_DOT_MIN_RADIUS_PX = 3.5;

const INNER_DOT_MIN_C = 0.01;

const arrivalOf = ({ scene, frame }: MapPaint, index: number) =>
  scene.band[index] === BAND_MINE ? arrival(scene.world.landAtMs[index], frame.introMs) : 1;

const focusAlphaOf = ({ shown, keep, amount }: MapFocusFrame, index: number) =>
  shown === null || shown === index || keep?.[index] === 1
    ? 1
    : lerp({ from: 1, to: DIMMED_ALPHA, t: amount });

const flush = ({ ctx, theme }: MapPaint, batch: NodeBatch) => {
  if (batch.size === 0) return;

  ctx.globalAlpha = batch.alpha;

  if (batch.band === BAND_CIRCLES) {
    ctx.strokeStyle = theme.grey;
    ctx.lineWidth = CIRCLES_STROKE_PX;
    ctx.stroke();
  } else {
    ctx.fillStyle = batch.band === BAND_MINE ? theme.yours : theme.faint;
    ctx.fill();
  }

  batch.size = 0;

  if (batch.dots.length === 0) return;

  ctx.globalAlpha = batch.alpha * batch.c;
  ctx.fillStyle = theme.ground;
  ctx.beginPath();

  for (const dot of batch.dots.splice(0)) {
    morphPath(ctx, { shape: "circle", ...dot, c: 0 });
  }

  ctx.fill();
};

const addToBatch = ({ paint, batch, band, alpha, type, x, y, r }: AddToBatchOptions) => {
  if (batch.band !== band || batch.alpha !== alpha) flush(paint, batch);

  if (batch.size === 0) {
    batch.band = band;
    batch.alpha = alpha;
    paint.ctx.beginPath();
  }

  morphPath(paint.ctx, { shape: TYPE_SHAPES[type], x, y, r, c: batch.c });
  batch.size += 1;

  if (band !== BAND_MINE || type !== PERSON_TYPE_INDEX) return;
  if (r <= INNER_DOT_MIN_RADIUS_PX || batch.c <= INNER_DOT_MIN_C) return;

  batch.dots.push({ x, y, r: r * INNER_DOT_SCALE });
};

export const drawNodes = (paint: MapPaint, { labels }: DrawNodesOptions) => {
  const { ctx, scene, frame, viewport } = paint;
  const { world } = scene;
  const { z } = frame.view;
  const { m, c, nodesAlpha } = morphProgress(z);
  const mineAlpha = lerp({ from: 0.9, to: 1, t: m });
  const batch: NodeBatch = { band: -1, alpha: 0, size: 0, c, dots: [] };
  const visible: MapVisibleNode[] = [];
  const last = world.priority.length - 1;

  for (const position of world.priority.keys()) {
    const index = world.priority[last - position];
    const band = scene.band[index];
    const x = paint.sx(world.x[index]);
    const y = paint.sy(world.y[index]);

    if (x <= -ON_SCREEN_PAD_PX || x >= viewport.width + ON_SCREEN_PAD_PX) continue;
    if (y <= -ON_SCREEN_PAD_PX || y >= viewport.height + ON_SCREEN_PAD_PX) continue;

    const arrived = arrivalOf(paint, index);

    if (arrived <= 0) continue;

    const entry = EASE_OUT(arrived);
    const bandAlpha = band === BAND_MINE ? mineAlpha : nodesAlpha;
    const alpha = bandAlpha * entry * focusAlphaOf(frame.focus, index);

    if (alpha < MIN_NODE_ALPHA) continue;

    const salience = scene.salience[index];
    const type = scene.type[index];
    const person = type === PERSON_TYPE_INDEX;
    const rest = lerp({
      from: dotRadius(band, salience),
      to: nodeRadius({ band, person, salience, z }),
      t: m,
    });
    const r = rest * lerp({ from: ARRIVING_SCALE, to: 1, t: entry });

    addToBatch({ paint, batch, band, alpha, type, x, y, r });
    labels.anchor(`n${index}`, { x, y, r: rest });
    visible.push({ index, x, y, r });
  }

  flush(paint, batch);
  ctx.globalAlpha = 1;

  return visible;
};
