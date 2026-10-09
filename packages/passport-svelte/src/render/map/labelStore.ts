import type {
  LabelAnchor,
  LabelBox,
  LabelCandidate,
  LabelGuard,
  LabelSprites,
  LabelStore,
  MapPaint,
} from "./types";
import { Array, Option, Order } from "effect";
import { TAU } from "#model/constants.ts";
import { EASE_OUT, smoothstep } from "./curves";
import { insideViewport, overlapsAny, padBox } from "./labelBoxes";

const PARALLAX = 0.035;

const ENTER_SLIDE_PX = 10;

const SLOT_GAP_PX = 6;

const CELL_W_PX = 190;

const CELL_H_PX = 54;

const KEPT_PAD_PX = 1;

const FRESH_PAD_PX = 7;

const MIN_CENTRE_FADE = 0.12;

const DISTANCE_STEP = 0.3;

const DISTANCE_STEPS = 2;

const DISTANCE_PENALTY = 0.8;

const KEEP_ZOOM_FADE = 0.35;

const SPAWN_MIN_ZOOM_VELOCITY = -0.35;

const FADING_ALPHA = 0.05;

const SETTLED_DELTA = 0.01;

const DRAWN_ALPHA = 0.02;

const PEAK_DOT_R = 2.6;

type LabelSide = "right" | "left";

const OTHER_SIDE: Readonly<Record<LabelSide, LabelSide>> = { right: "left", left: "right" };

const DEFAULT_SIDES: readonly LabelSide[] = ["right", "left"];

interface LabelDisc {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

interface LabelExtent {
  readonly side: LabelSide;
  readonly w: number;
  readonly h: number;
}

interface LabelItem {
  alpha: number;
  on: boolean;
  text: string;
  font: string;
  color: string;
  h: number;
  w: number;
  anchor: string;
  side: LabelSide;
  dot: string | undefined;
  bornZ: number;
  centre: number;
  placed: boolean;
  rx: number;
  ry: number;
  ax: number;
  ay: number;
  x0: number;
  y0: number;
}

interface LabelTrial extends LabelExtent {
  readonly at: LabelDisc;
  readonly kept: boolean;
}

interface PlacementPass {
  readonly paint: MapPaint;
  readonly guard: LabelGuard | null;
  readonly placed: LabelBox[];
  readonly cells: Set<string>;
  readonly chosen: Set<string>;
}

interface ScoredCandidate {
  readonly candidate: LabelCandidate;
  readonly at: LabelDisc;
  readonly order: number;
  readonly score: number;
}

const UNPLACED = { centre: 1, placed: false, rx: 0, ry: 0, ax: 0, ay: 0, x0: 0, y0: 0 };

const byScore = Order.combine(
  Order.mapInput(Order.number, (entry: ScoredCandidate) => entry.score),
  Order.mapInput(Order.number, (entry: ScoredCandidate) => entry.order),
);

const outsideGuard = (box: LabelBox, guard: LabelGuard | null) =>
  guard !== null &&
  [
    [box.x0, box.y0],
    [box.x1, box.y0],
    [box.x0, box.y1],
    [box.x1, box.y1],
  ].some(([x, y]) => Math.hypot(x - guard.cx, y - guard.cy) > guard.r);

const slotBox = (at: LabelDisc, { side, w, h }: LabelExtent) => {
  const x0 = side === "right" ? at.x + at.r + SLOT_GAP_PX : at.x - at.r - SLOT_GAP_PX - w;
  const y0 = at.y - h / 2;

  return { x0, y0, x1: x0 + w, y1: y0 + h };
};

const withParallax = ({ cx, cy }: MapPaint, anchor: LabelAnchor) => ({
  x: anchor.x + (anchor.x - cx) * PARALLAX,
  y: anchor.y + (anchor.y - cy) * PARALLAX,
  r: anchor.r,
});

const centreDistance = ({ cx, cy, viewport }: MapPaint, at: LabelDisc) =>
  Math.hypot((at.x - cx) / (viewport.width * 0.5), (at.y - cy) / (viewport.height * 0.5));

const centreFade = (distance: number) => 1 - smoothstep({ from: 0.42, to: 0.9, x: distance });

const zoomFade = (bornZ: number, z: number) =>
  1 - smoothstep({ from: 0.05, to: 0.3, x: Math.log(bornZ / z) });

const cellOf = (at: LabelDisc) => `${Math.floor(at.x / CELL_W_PX)}|${Math.floor(at.y / CELL_H_PX)}`;

const sidesFor = (prev: LabelItem | undefined, kept: boolean) => {
  if (prev === undefined) return DEFAULT_SIDES;
  if (kept || prev.alpha > FADING_ALPHA) return [prev.side];

  return [prev.side, OTHER_SIDE[prev.side]];
};

const fits = (pass: PlacementPass, trial: LabelTrial) => {
  const box = slotBox(trial.at, trial);
  const pad = trial.kept ? KEPT_PAD_PX : FRESH_PAD_PX;

  return (
    (trial.kept || insideViewport(box, pass.paint.viewport)) &&
    !overlapsAny(padBox(box, pad), pass.placed) &&
    !outsideGuard(box, pass.guard)
  );
};

interface LabelStoreOptions {
  readonly depth: boolean;
  readonly fadeInMs: number;
  readonly fadeOutMs: number;
  readonly sprites: LabelSprites;
  readonly nodeAnchor?: (index: number) => LabelAnchor | undefined;
}

const NODE_KEY = /^n(\d+)$/;

export const createLabelStore = ({
  depth,
  fadeInMs,
  fadeOutMs,
  sprites,
  nodeAnchor = () => undefined,
}: LabelStoreOptions): LabelStore => {
  const items = new Map<string, LabelItem>();
  const anchors = new Map<string, LabelAnchor>();
  const anchorOf = (key: string) => {
    const registered = anchors.get(key);
    const node = registered === undefined ? NODE_KEY.exec(key) : null;

    return node === null ? registered : nodeAnchor(Number(node[1]));
  };
  const project = (paint: MapPaint, anchor: LabelAnchor) =>
    depth ? withParallax(paint, anchor) : anchor;
  const fadeOf = (item: LabelItem, z: number) => (depth ? zoomFade(item.bornZ, z) : 1);
  const showing = (item: LabelItem | undefined, z: number) =>
    item?.on === true && fadeOf(item, z) > KEEP_ZOOM_FADE;

  const scoreCandidates = (paint: MapPaint, candidates: readonly LabelCandidate[]) =>
    Array.filterMap(candidates, (candidate, order) => {
      const anchor = anchorOf(candidate.anchor);

      if (anchor === undefined) return Option.none();

      const at = project(paint, anchor);
      const distance = depth ? centreDistance(paint, at) : 0;

      if (depth && centreFade(distance) < MIN_CENTRE_FADE) return Option.none();

      const penalty = depth
        ? Math.min(DISTANCE_STEPS, Math.floor(distance / DISTANCE_STEP)) * DISTANCE_PENALTY
        : 0;

      return Option.some({ candidate, at, order, score: candidate.rank + penalty });
    });

  const place = (pass: PlacementPass, { candidate, at }: ScoredCandidate) => {
    const { z } = pass.paint.frame.view;
    const prev = items.get(candidate.key);
    const kept = showing(prev, z);
    const cell = candidate.cell === false ? null : cellOf(at);

    if (cell !== null && !kept && pass.cells.has(cell)) return;

    const w = pass.paint.textWidth(candidate.text, candidate.font);
    const side = sidesFor(prev, kept).find((trial) =>
      fits(pass, { at, side: trial, w, h: candidate.h, kept }),
    );

    if (side === undefined) return;

    pass.placed.push(slotBox(at, { side, w, h: candidate.h }));
    pass.chosen.add(candidate.key);

    if (cell !== null) pass.cells.add(cell);

    items.set(candidate.key, {
      ...(prev ?? UNPLACED),
      alpha: prev?.side === side ? prev.alpha : 0,
      on: true,
      text: candidate.text,
      font: candidate.font,
      color: candidate.color,
      h: candidate.h,
      w,
      anchor: candidate.anchor,
      side,
      dot: candidate.dot,
      bornZ: kept ? (prev?.bornZ ?? z) : z,
    });
  };

  const select: LabelStore["select"] = (paint, { candidates, blockers, guard }) => {
    const { z } = paint.frame.view;
    const pass = {
      paint,
      guard,
      placed: [...blockers],
      cells: new Set<string>(),
      chosen: new Set<string>(),
    };
    const scored = scoreCandidates(paint, candidates);
    const kept = scored.filter(({ candidate }) => showing(items.get(candidate.key), z));
    const frozen = depth && paint.frame.zoomVelocity < SPAWN_MIN_ZOOM_VELOCITY;
    const fresh = frozen
      ? []
      : Array.sort(
          scored.filter(({ candidate }) => items.get(candidate.key)?.on !== true),
          byScore,
        );

    for (const entry of [...kept, ...fresh]) place(pass, entry);

    for (const [key, item] of items) {
      if (!pass.chosen.has(key)) item.on = false;
    }
  };

  const follow = (paint: MapPaint, item: LabelItem) => {
    const anchor = anchorOf(item.anchor);

    if (anchor === undefined) {
      item.on = false;
      return;
    }

    if (anchor.text && anchor.text !== item.text) {
      item.text = anchor.text;
      item.w = paint.textWidth(anchor.text, item.font);
    }

    const at = project(paint, anchor);
    const box = slotBox(at, item);

    item.rx = box.x0;
    item.ry = box.y0;
    item.ax = anchor.x;
    item.ay = anchor.y;
    item.centre = depth ? centreFade(centreDistance(paint, at)) : 1;
    item.placed = true;
  };

  const slide = ({ cx, cy }: MapPaint, item: LabelItem) => {
    const dx = item.ax - cx;
    const dy = item.ay - cy;
    const length = Math.hypot(dx, dy) || 1;
    const offset = depth ? (1 - EASE_OUT(item.alpha)) * ENTER_SLIDE_PX : 0;

    item.x0 = item.rx + (dx / length) * offset;
    item.y0 = item.ry + (dy / length) * offset;
  };

  const update: LabelStore["update"] = (paint) => {
    const { dtMs } = paint.frame;
    const settling = Array.map(Array.fromIterable(items), ([key, item]) => {
      follow(paint, item);

      const target = item.on ? 1 : 0;

      item.alpha +=
        (target - item.alpha) * (1 - Math.exp(-dtMs / (item.on ? fadeInMs : fadeOutMs)));

      if ((!item.on && item.alpha < SETTLED_DELTA) || !item.placed) items.delete(key);
      else slide(paint, item);

      return Math.abs(target - item.alpha) > SETTLED_DELTA;
    });

    return settling.includes(true);
  };

  const paintLabel = (paint: MapPaint, item: LabelItem) => {
    const { ctx } = paint;

    if (item.dot !== undefined) {
      ctx.fillStyle = item.dot;
      ctx.beginPath();
      ctx.arc(item.ax, item.ay, PEAK_DOT_R, 0, TAU);
      ctx.fill();
    }

    const sprite = sprites.get(paint, item);

    if (sprite === null) return;

    ctx.drawImage(
      sprite.image,
      item.x0 - sprite.pad,
      item.y0 - sprite.pad,
      sprite.width,
      sprite.height,
    );
  };

  const draw: LabelStore["draw"] = (paint, dim) => {
    const { z } = paint.frame.view;

    for (const item of items.values()) {
      const alpha =
        item.alpha * item.centre * (depth ? zoomFade(item.bornZ, z) * dim(item.anchor) : 1);

      if (alpha <= DRAWN_ALPHA) continue;

      paint.ctx.globalAlpha = alpha;
      paintLabel(paint, item);
    }

    paint.ctx.globalAlpha = 1;
  };

  return {
    clear: () => items.clear(),
    beginFrame: () => anchors.clear(),
    anchor: (key, anchor) => {
      const prev = anchors.get(key);

      if (prev === undefined || (anchor.weight ?? 1) > (prev.weight ?? 1)) anchors.set(key, anchor);
    },
    select,
    update,
    draw,
  };
};
