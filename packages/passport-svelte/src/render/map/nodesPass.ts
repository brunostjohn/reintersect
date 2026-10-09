import type { Point } from "#geometry/types.ts";
import type { MapFocusFrame } from "#render/frame.ts";
import type { KeyedRun } from "./keyedRuns";
import type { LodFrame, MapPaint, MapVisibleNode } from "./types";
import {
  BAND_CIRCLES,
  BAND_MINE,
  BAND_UNEXPLORED,
  NODE_TYPES,
  PERSON_TYPE_INDEX,
} from "#model/constants.ts";
import { arrival } from "#model/intro.ts";
import { EASE_OUT, lerp } from "./curves";
import { ALPHA_STEPS, alphaStep, type createKeyedRuns, runItem } from "./keyedRuns";
import { clusterDensity, clusterScale } from "./lod";
import { morphPath, morphProgress, shapeOf } from "./morph";

interface DrawNodesOptions {
  readonly lod: LodFrame;
  readonly runs: ReturnType<typeof createKeyedRuns>;
}

interface RunPaint {
  readonly paint: MapPaint;
  readonly visible: readonly MapVisibleNode[];
  readonly c: number;
}

const TYPE_SHAPES = NODE_TYPES.map(shapeOf);

const ON_SCREEN_PAD_PX = 40;

const MIN_NODE_ALPHA = 0.02;

const MIN_SHOW = 0.01;

const DIMMED_ALPHA = 0.28;

const ARRIVING_SCALE = 0.6;

const CIRCLES_STROKE_PX = 1.1;

const INNER_DOT_SCALE = 0.36;

const INNER_DOT_MIN_RADIUS_PX = 3.5;

const INNER_DOT_MIN_C = 0.01;

const BAND_KEYS = ALPHA_STEPS + 1;

const runKeyOf = (band: number, alpha: number) =>
  (BAND_UNEXPLORED - band) * BAND_KEYS + alphaStep(alpha);

const arrivalOf = ({ scene, frame }: MapPaint, index: number) =>
  scene.band[index] === BAND_MINE ? arrival(scene.world.landAtMs[index], frame.introMs) : 1;

const focusAlphaOf = ({ shown, keep, amount }: MapFocusFrame, index: number) =>
  shown === null || shown === index || keep?.[index] === 1
    ? 1
    : lerp({ from: 1, to: DIMMED_ALPHA, t: amount });

const hasInnerDot = ({ paint, c }: RunPaint, { index, r }: MapVisibleNode) =>
  paint.scene.band[index] === BAND_MINE &&
  paint.scene.type[index] === PERSON_TYPE_INDEX &&
  r > INNER_DOT_MIN_RADIUS_PX &&
  c > INNER_DOT_MIN_C;

const paintRun = (run: RunPaint, { key, items }: KeyedRun) => {
  const { ctx, theme, scene } = run.paint;
  const band = BAND_UNEXPLORED - Math.floor(key / BAND_KEYS);
  const alpha = (key % BAND_KEYS) / ALPHA_STEPS;
  const nodes = Array.from(items, (item) => run.visible[runItem(item)]);
  const dotted = nodes.filter((node) => hasInnerDot(run, node));

  ctx.globalAlpha = alpha;
  ctx.beginPath();

  for (const { index, x, y, r } of nodes) {
    morphPath(ctx, { shape: TYPE_SHAPES[scene.type[index]], x, y, r, c: run.c });
  }

  if (band === BAND_CIRCLES) {
    ctx.strokeStyle = theme.grey;
    ctx.lineWidth = CIRCLES_STROKE_PX;
    ctx.stroke();
  } else {
    ctx.fillStyle = band === BAND_MINE ? theme.yours : theme.faint;
    ctx.fill();
  }

  if (dotted.length === 0) return;

  ctx.globalAlpha = alpha * run.c;
  ctx.fillStyle = theme.ground;
  ctx.beginPath();

  for (const { x, y, r } of dotted) {
    morphPath(ctx, { shape: "circle", x, y, r: r * INNER_DOT_SCALE, c: 0 });
  }

  ctx.fill();
};

interface NodeLook {
  readonly lod: LodFrame;
  readonly mineAlpha: number;
  readonly nodesAlpha: number;
}

const onScreen = ({ viewport }: MapPaint, { x, y }: Point) =>
  x > -ON_SCREEN_PAD_PX &&
  x < viewport.width + ON_SCREEN_PAD_PX &&
  y > -ON_SCREEN_PAD_PX &&
  y < viewport.height + ON_SCREEN_PAD_PX;

interface NodeDraw {
  readonly paint: MapPaint;
  readonly look: NodeLook;
  readonly index: number;
}

const drawnAs = ({ paint, look, index }: NodeDraw) => {
  const { lod } = look;
  const arrived = arrivalOf(paint, index);

  if (lod.show[index] < MIN_SHOW || arrived <= 0) return null;

  const entry = EASE_OUT(arrived);
  const weight = lod.weight[index];
  const bandAlpha = paint.scene.band[index] === BAND_MINE ? look.mineAlpha : look.nodesAlpha;
  const alpha =
    bandAlpha *
    entry *
    lod.show[index] *
    clusterDensity(weight) *
    focusAlphaOf(paint.frame.focus, index);

  if (alpha < MIN_NODE_ALPHA) return null;

  return {
    alpha,
    r: lod.radius[index] * clusterScale(weight) * lerp({ from: ARRIVING_SCALE, to: 1, t: entry }),
  };
};

export const drawNodes = (paint: MapPaint, { lod, runs }: DrawNodesOptions) => {
  const { ctx, scene, frame } = paint;
  const { world } = scene;
  const { m, c, nodesAlpha } = morphProgress(frame.view.z);
  const look = { lod, mineAlpha: lerp({ from: 0.9, to: 1, t: m }), nodesAlpha };
  const visible: MapVisibleNode[] = [];
  const last = world.priority.length - 1;

  for (const position of world.priority.keys()) {
    const index = world.priority[last - position];
    const x = paint.sx(world.x[index]);
    const y = paint.sy(world.y[index]);
    const drawn = onScreen(paint, { x, y }) ? drawnAs({ paint, look, index }) : null;

    if (drawn === null) continue;

    runs.add(runKeyOf(scene.band[index], drawn.alpha), visible.length);
    visible.push({ index, x, y, r: drawn.r });
  }

  for (const run of runs.drain()) paintRun({ paint, visible, c }, run);

  ctx.globalAlpha = 1;

  return visible;
};
