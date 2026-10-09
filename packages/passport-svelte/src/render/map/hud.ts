import type { PassportCountLine, PassportScene } from "#types.ts";
import type { MapPaint } from "./types";
import { formatMonthYear } from "#model/format.ts";
import { GROW_MS } from "#model/intro.ts";
import { mapMono } from "#render/theme.ts";

const LEFT_PX = 20;

const MONTH_BOTTOM_PX = 38;

const COUNT_BOTTOM_PX = 20;

const TRACKING = "0.08em";

const FONT = mapMono(500, 11);

const MIN_ALPHA = 0.01;

interface HudDraw {
  readonly alpha: number;
  readonly doneCount: number;
  readonly lastDayMs: number;
  readonly countLine: PassportCountLine;
}

export const hudProgress = (scene: PassportScene, introMs: number) => {
  const { mine, landAtMs } = scene.world;
  const doneCount = mine.filter((index) => landAtMs[index] + GROW_MS <= introMs).length;
  const latest = mine[Math.max(0, doneCount - 1)];

  return {
    doneCount,
    lastDayMs: mine.length === 0 ? scene.startMs : scene.firstSeenMs[latest],
  };
};

export const drawHud = (paint: MapPaint, { alpha, doneCount, lastDayMs, countLine }: HudDraw) => {
  if (alpha <= MIN_ALPHA) return;

  const { ctx, scene, theme, viewport } = paint;
  const yours = countLine({ count: doneCount, total: scene.count - 1 });

  ctx.globalAlpha = alpha;
  ctx.letterSpacing = TRACKING;
  ctx.font = FONT;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = theme.secondary;
  ctx.fillText(
    formatMonthYear(lastDayMs).toLocaleUpperCase(),
    LEFT_PX,
    viewport.height - MONTH_BOTTOM_PX,
  );
  ctx.fillStyle = theme.yoursText;
  ctx.fillText(yours.toLocaleUpperCase(), LEFT_PX, viewport.height - COUNT_BOTTOM_PX);
  ctx.letterSpacing = "0px";
  ctx.globalAlpha = 1;
};
