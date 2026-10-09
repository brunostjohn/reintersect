import type { MapOverlayFrame } from "#render/frame.ts";
import type { MapTheme } from "#render/theme.ts";
import type { PassportScene, SceneDecisionSeries } from "#types.ts";
import type { MapPaint } from "./types";
import { TAU } from "#model/constants.ts";
import { formatMonthYear } from "#model/format.ts";
import { mapMono } from "#render/theme.ts";
import { DECISIONS_SWEEP_FROM_MS, DECISIONS_SWEEP_MS } from "#story/timing.ts";
import { EASE_OUT } from "./curves";
import { RING_RADIUS } from "./ring";
import { veil } from "./storyVeil";

const VEIL_ALPHA = 0.5;

const BAR_GAP_PX = 10;

const MAX_UNIT_PX = 10;

const REACH_SHARE = 0.11;

const MIN_BAR_PX = 2;

const BAR_FILL = 0.5;

const GROW_RATE = 5;

const SEGMENT_TRIM_PX = 1;

const STUB_PX = 3;

const STUB_WIDTH_PX = 1.5;

const LABEL_FROM_MS = 300;

const LABEL_SPAN_MS = 500;

const LABEL_GAP_X_PX = 10;

const LABEL_GAP_Y_PX = 14;

const LABEL_HALO_PX = 4;

const LABEL_TRACKING = "0.08em";

const LABEL_FONT = mapMono(500, 10.5);

const LAYERS = ["yours", "soft", "grey"] as const satisfies readonly (keyof MapTheme)[];

const weekly = (series: Float32Array, index: number) =>
  series[index] - (index > 0 ? series[index - 1] : 0);

const decisionWeeks = (count: number, series: SceneDecisionSeries) =>
  Array.from({ length: count }, (_, index) => {
    const shaped = weekly(series.shaped, index);
    const owned = weekly(series.owned, index);
    const kept = weekly(series.kept, index);
    const angle = -Math.PI / 2 + ((index + 0.5) / count) * TAU;

    return {
      index,
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      total: shaped + owned + kept,
      counts: [shaped, owned, kept],
      starts: [0, shaped, shaped + owned],
    };
  });

interface WeekRays {
  readonly cx: number;
  readonly cy: number;
  readonly r0: number;
  readonly unit: number;
  readonly alpha: number;
}

export const createDecisionsOverlay = (scene: PassportScene) => {
  const series = scene.chapters.decisions?.weekly;
  const weeks = series === undefined ? [] : decisionWeeks(scene.weeks.length, series);
  const weekMax = Math.max(1, ...weeks.map(({ total }) => total));
  const grows = new Float32Array(weeks.length);
  const firstWeek = formatMonthYear(scene.weeks[0]).toLocaleUpperCase();

  const drawBars = ({ ctx, theme }: MapPaint, { cx, cy, r0, unit, alpha }: WeekRays) => {
    ctx.lineCap = "butt";
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(MIN_BAR_PX, ((TAU * r0) / weeks.length) * BAR_FILL);

    for (const [layer, color] of LAYERS.entries()) {
      ctx.strokeStyle = theme[color];
      ctx.beginPath();

      for (const week of weeks) {
        const grown = unit * grows[week.index];
        const from = r0 + week.starts[layer] * grown;
        const to = from + week.counts[layer] * grown - SEGMENT_TRIM_PX;

        if (grows[week.index] <= 0 || to <= from) continue;

        ctx.moveTo(cx + week.cos * from, cy + week.sin * from);
        ctx.lineTo(cx + week.cos * to, cy + week.sin * to);
      }

      ctx.stroke();
    }
  };

  const drawStubs = ({ ctx, theme }: MapPaint, { cx, cy, r0, alpha }: WeekRays) => {
    ctx.lineWidth = STUB_WIDTH_PX;
    ctx.strokeStyle = theme.faint;

    for (const week of weeks) {
      const grow = grows[week.index];

      if (week.total > 0 || grow <= 0) continue;

      ctx.globalAlpha = alpha * grow;
      ctx.beginPath();
      ctx.moveTo(cx + week.cos * r0, cy + week.sin * r0);
      ctx.lineTo(cx + week.cos * (r0 + STUB_PX), cy + week.sin * (r0 + STUB_PX));
      ctx.stroke();
    }
  };

  const drawFirstWeek = ({ ctx, theme }: MapPaint, { cx, cy, r0, unit, alpha }: WeekRays) => {
    const x = cx + LABEL_GAP_X_PX;
    const y = cy - r0 - unit * weekMax - LABEL_GAP_Y_PX;

    ctx.globalAlpha = alpha;
    ctx.letterSpacing = LABEL_TRACKING;
    ctx.font = LABEL_FONT;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = LABEL_HALO_PX;
    ctx.strokeStyle = theme.ground;
    ctx.strokeText(firstWeek, x, y);
    ctx.fillStyle = theme.secondary;
    ctx.fillText(firstWeek, x, y);
    ctx.letterSpacing = "0px";
  };

  const draw = (paint: MapPaint, { alpha, elapsedMs }: MapOverlayFrame) => {
    if (weeks.length === 0) return;

    const { width, height } = paint.viewport;
    const sweep = (elapsedMs - DECISIONS_SWEEP_FROM_MS) / DECISIONS_SWEEP_MS;
    const labelIn = EASE_OUT((elapsedMs - LABEL_FROM_MS) / LABEL_SPAN_MS);
    const rays = {
      cx: paint.sx(0),
      cy: paint.sy(0),
      r0: RING_RADIUS * paint.scale + BAR_GAP_PX,
      unit: Math.min(MAX_UNIT_PX, (Math.min(width, height) * REACH_SHARE) / weekMax),
      alpha,
    };

    for (const week of weeks) {
      grows[week.index] = EASE_OUT((sweep - week.index / weeks.length) * GROW_RATE);
    }

    veil(paint, { alpha: VEIL_ALPHA * alpha });
    drawBars(paint, rays);
    drawStubs(paint, rays);

    if (labelIn > 0) drawFirstWeek(paint, { ...rays, alpha: alpha * labelIn });

    paint.ctx.globalAlpha = 1;
  };

  return { draw };
};
