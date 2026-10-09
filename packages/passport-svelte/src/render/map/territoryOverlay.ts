import type { MapOverlayFrame } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import type { MapPaint } from "./types";
import { Array } from "effect";
import { territoryAppearMs } from "#story/timing.ts";
import { EASE_OUT, lerp } from "./curves";
import { RING_INSET, RING_RADIUS, ringArcWidth } from "./ring";
import { veil } from "./storyVeil";

const VEIL_ALPHA = 0.6;

const WEDGE_REACH = 3;

const SWEEP_MS = 1100;

const BRACKET_GAP_PX = 7;

const BRACKET_WIDTH_PX = 1.5;

export const createTerritoryOverlay = (scene: PassportScene) => {
  const { territories, maxMine } = scene.world;
  const chosen = Array.filterMap(scene.chapters.territory?.ids ?? [], (id) =>
    Array.findFirst(territories, (territory) => territory.id === id),
  );

  const draw = (paint: MapPaint, { alpha, elapsedMs }: MapOverlayFrame) => {
    if (chosen.length === 0) return;

    const { ctx, theme, viewport, frame } = paint;
    const cx = paint.sx(0);
    const cy = paint.sy(0);
    const wedge = Math.max(viewport.width, viewport.height) * WEDGE_REACH;

    veil(paint, {
      alpha: VEIL_ALPHA * alpha,
      keep: (g) => {
        for (const { start, end } of chosen) {
          g.moveTo(cx, cy);
          g.arc(cx, cy, wedge, start, end);
          g.closePath();
        }
      },
    });
    ctx.lineCap = "round";
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = theme.yours;
    ctx.lineWidth = BRACKET_WIDTH_PX;

    for (const [rank, territory] of chosen.entries()) {
      const sweep = EASE_OUT((elapsedMs - territoryAppearMs(rank)) / SWEEP_MS);

      if (sweep <= 0) continue;

      const from = territory.start + RING_INSET;
      const to = territory.end - RING_INSET;
      const arcWidth = ringArcWidth(territory.mine / maxMine) * frame.view.z;
      const radius = RING_RADIUS * paint.scale + arcWidth / 2 + BRACKET_GAP_PX;

      ctx.beginPath();
      ctx.arc(cx, cy, radius, from, lerp({ from, to, t: sweep }));
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
  };

  return { draw };
};
