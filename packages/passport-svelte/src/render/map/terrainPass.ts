import type { ContourLevel, Terrain } from "#terrain/types.ts";
import type { MapPaint, TerrainPathLevel, TerrainPaths } from "./types";
import { TAU } from "#model/constants.ts";
import { GROWTH_FROM_MS, GROWTH_SPAN_MS, GROWTH_STEPS } from "#model/intro.ts";
import { clampUnit, EASE_OUT, smoothstep } from "./curves";

const SEGMENT_STRIDE = 4;

const REVEAL_FROM_MS = 150;

const REVEAL_SPAN_MS = 900;

const REVEAL_RADIUS = 1.15;

const MIN_REVEAL_RADIUS = 0.001;

const FINAL_SPAN_MS = 300;

const MIN_LAYER_ALPHA = 0.01;

const NO_LEVELS: readonly TerrainPathLevel[] = [];

const levelPath = ({ k, segments }: ContourLevel) => {
  const path = new Path2D();

  for (const offset of segments.keys()) {
    if (offset % SEGMENT_STRIDE !== 0) continue;

    path.moveTo(segments[offset], segments[offset + 1]);
    path.lineTo(segments[offset + 2], segments[offset + 3]);
  }

  return { k, path };
};

export const createTerrainPaths = (terrain: Terrain) => ({
  mine: terrain.mine.map(levelPath),
  rest: terrain.rest.map(levelPath),
  growth: terrain.growth.map((levels) => levels.map(levelPath)),
});

const crossfade = (f: number) => ({ outgoing: 1 - f * f, incoming: 1 - (1 - f) * (1 - f) });

const mineLayers = (paths: TerrainPaths, introMs: number) => {
  const growth = clampUnit((introMs - GROWTH_FROM_MS) / GROWTH_SPAN_MS) * GROWTH_STEPS;

  if (growth >= GROWTH_STEPS) {
    const settle = EASE_OUT((introMs - GROWTH_FROM_MS - GROWTH_SPAN_MS) / FINAL_SPAN_MS);
    const { outgoing, incoming } = crossfade(settle);

    return [
      { levels: paths.growth[GROWTH_STEPS - 1] ?? NO_LEVELS, alpha: outgoing },
      { levels: paths.mine, alpha: incoming },
    ];
  }

  const step = Math.floor(growth);
  const { outgoing, incoming } = crossfade(growth - step);

  return [
    { levels: paths.growth[step - 1] ?? NO_LEVELS, alpha: outgoing },
    { levels: paths.growth[step] ?? NO_LEVELS, alpha: incoming },
  ];
};

export const drawTerrain = (paint: MapPaint, paths: TerrainPaths) => {
  const { ctx, theme, frame, scale } = paint;
  const terrainAlpha = 1 - 0.75 * smoothstep({ from: 2, to: 3.6, x: frame.view.z });
  const reveal = EASE_OUT((frame.introMs - REVEAL_FROM_MS) / REVEAL_SPAN_MS) * REVEAL_RADIUS;

  ctx.save();
  ctx.translate(paint.sx(0), paint.sy(0));
  ctx.scale(scale, scale);
  ctx.save();

  if (reveal < REVEAL_RADIUS) {
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(MIN_REVEAL_RADIUS, reveal), 0, TAU);
    ctx.clip();
  }

  ctx.strokeStyle = theme.grey;
  ctx.lineWidth = 0.9 / scale;

  for (const { k, path } of paths.rest) {
    ctx.globalAlpha = terrainAlpha * (0.35 + 0.12 * k);
    ctx.stroke(path);
  }

  ctx.restore();
  ctx.strokeStyle = theme.yours;

  for (const { levels, alpha } of mineLayers(paths, frame.introMs)) {
    if (alpha < MIN_LAYER_ALPHA) continue;

    for (const { k, path } of levels) {
      ctx.globalAlpha = alpha * terrainAlpha * (0.4 + 0.12 * k);
      ctx.lineWidth = (0.9 + 0.25 * k) / scale;
      ctx.stroke(path);
    }
  }

  ctx.restore();
  ctx.globalAlpha = 1;
};
