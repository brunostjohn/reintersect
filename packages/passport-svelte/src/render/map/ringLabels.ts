import type { PassportCountLine, SceneWorldTerritory } from "#types.ts";
import type { MapPaint } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Number, Order } from "effect";
import { mapFont, mapMono } from "#render/theme.ts";
import { RING_RADIUS, ringArcWidth } from "./ring";

const LABEL_GAP_PX = 12;

const EDGE_MARGIN_PX = 10;

const SIDE_THRESHOLD = 0.25;

const NAMED_BOX = { height: 32, lineY: 18 } as const;

const LINE_BOX = { height: 14, lineY: 0 } as const;

const NAME_PX = 14;

const LINE_PX = 10;

const LINE_TRACKING_PX = 0.6;

const LINE_TRACKING = "0.06em";

const MIN_ALPHA = 0.01;

const COLLISION_PAD_PX = 6;

const NAME_WEIGHT = { yours: 620, others: 450 } as const;

const LINE_FONT = mapMono(500, LINE_PX);

interface RingLabelsDraw {
  readonly alpha: number;
  readonly counts: ArrayLike<number>;
  readonly countLine: PassportCountLine;
}

interface LabelLayoutOptions {
  readonly paint: MapPaint;
  readonly territory: SceneWorldTerritory;
  readonly slot: number;
  readonly live: number;
  readonly countLine: PassportCountLine;
  readonly spelledOut: boolean;
}

const sideShift = (direction: number) => {
  if (direction > SIDE_THRESHOLD) return 0;
  if (direction < -SIDE_THRESHOLD) return 1;

  return 0.5;
};

const summaryLine = ({ territory, live, countLine, spelledOut }: LabelLayoutOptions) => {
  if (territory.mine === 0) return m.passport_map_not_yet({ total: territory.total });

  const count = { count: Math.round(live), total: territory.total };

  return spelledOut ? countLine(count) : m.passport_map_count_short(count);
};

const layoutLabel = (options: LabelLayoutOptions) => {
  const { paint, territory, slot } = options;
  const { scene, theme, viewport, frame } = paint;
  const yours = territory.mine > 0;
  const { name } = scene.territories[slot];
  const box = name.length > 0 ? NAMED_BOX : LINE_BOX;
  const line = summaryLine(options).toLocaleUpperCase();
  const nameFont = mapFont(yours ? NAME_WEIGHT.yours : NAME_WEIGHT.others, NAME_PX);
  const width = Math.max(
    paint.textWidth(name, nameFont),
    paint.textWidth(line, LINE_FONT) + line.length * LINE_TRACKING_PX,
  );
  const share = territory.mine / scene.world.maxMine;
  const reach = RING_RADIUS * paint.scale + (ringArcWidth(share) * frame.view.z) / 2 + LABEL_GAP_PX;
  const cosine = Math.cos(territory.mid);
  const sine = Math.sin(territory.mid);
  const anchoredX0 = paint.sx(0) + cosine * reach - width * sideShift(cosine);
  const x0 = Number.clamp(anchoredX0, {
    minimum: EDGE_MARGIN_PX,
    maximum: viewport.width - EDGE_MARGIN_PX - width,
  });
  const y0 = paint.sy(0) + sine * reach - box.height * sideShift(sine);

  return {
    name,
    line,
    nameFont,
    nameColor: yours ? theme.fg : theme.secondary,
    lineColor: yours ? theme.yoursText : theme.secondary,
    lineY: y0 + box.lineY,
    slot,
    clamped: x0 !== anchoredX0,
    hit: { territory: territory.id, x0, y0, x1: x0 + width, y1: y0 + box.height },
  };
};

type RingLabel = ReturnType<typeof layoutLabel>;

const PLACEMENT_ORDER = Order.combine(
  Order.reverse(
    Order.mapInput(
      Order.number,
      (entry: { territory: SceneWorldTerritory }) => entry.territory.mine,
    ),
  ),
  Order.reverse(
    Order.mapInput(
      Order.number,
      (entry: { territory: SceneWorldTerritory }) => entry.territory.total,
    ),
  ),
);

const collides = (label: RingLabel, placed: readonly RingLabel[]) =>
  placed.some(
    ({ hit }) =>
      label.hit.x0 < hit.x1 + COLLISION_PAD_PX &&
      label.hit.x1 > hit.x0 - COLLISION_PAD_PX &&
      label.hit.y0 < hit.y1 + COLLISION_PAD_PX &&
      label.hit.y1 > hit.y0 - COLLISION_PAD_PX,
  );

export const drawRingLabels = (paint: MapPaint, { alpha, counts, countLine }: RingLabelsDraw) => {
  if (alpha < MIN_ALPHA) return [];

  const { ctx } = paint;
  const { ringEmphasis, ringLabelAlpha } = paint.frame.look;
  const ordered = Array.sort(
    paint.scene.world.territories.map((territory, slot) => ({ territory, slot })),
    PLACEMENT_ORDER,
  );
  const layoutAt = (slot: number, spelledOut: boolean) =>
    layoutLabel({
      paint,
      territory: paint.scene.world.territories[slot],
      slot,
      live: counts[slot],
      countLine,
      spelledOut,
    });
  const placed = Array.reduce(ordered, [] as RingLabel[], (kept, { slot }) => {
    const label = layoutAt(slot, false);

    return collides(label, kept) ? kept : [...kept, label];
  });
  const spelled = Array.reduce(placed, placed, (current, label, at) => {
    const wide = layoutAt(label.slot, true);

    return wide.clamped || collides(wide, Array.remove(current, at))
      ? current
      : Array.replace(current, at, wide);
  });
  const labels = Array.sort(
    spelled,
    Order.mapInput(Order.number, (label: RingLabel) => label.slot),
  );

  ctx.textBaseline = "top";
  ctx.textAlign = "left";

  for (const { name, line, nameFont, nameColor, lineColor, lineY, slot, hit } of labels) {
    ctx.globalAlpha = alpha * ringEmphasis[slot] * ringLabelAlpha;

    if (name.length > 0) {
      ctx.font = nameFont;
      ctx.fillStyle = nameColor;
      ctx.fillText(name, hit.x0, hit.y0);
    }

    ctx.letterSpacing = LINE_TRACKING;
    ctx.font = LINE_FONT;
    ctx.fillStyle = lineColor;
    ctx.fillText(line, hit.x0, lineY);
    ctx.letterSpacing = "0px";
  }

  ctx.globalAlpha = 1;

  return labels.map(({ hit }) => hit);
};
