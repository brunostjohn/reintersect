import type { MapFocusFrame } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import type { LabelBox, LabelDim, LabelSprites, MapPaint, MapVisibleNode } from "./types";
import { Array, Option, Order } from "effect";
import { BAND_MINE, TAU } from "#model/constants.ts";
import { mapFont } from "#render/theme.ts";
import { EASE_OUT, lerp } from "./curves";
import { boxAround, insideViewport, overlapsAny, padBox } from "./labelBoxes";

const MIN_FOCUS = 0.01;

const STAGGER_MS = 40;

const STAGGER_STEPS = 12;

const GROW_MS = 360;

const LAND_DELAY_MS = 300;

const LAND_MS = 240;

const EDGE_GAP_PX = 3;

const BEND = 0.12;

const LINK_WIDTH_PX = 1.5;

const YOURS_LINK_ALPHA = 0.85;

const OTHER_LINK_ALPHA = 0.6;

const LANDING_RING_GAP_PX = 3.5;

const NAME_GAP_PX = 8;

const NAME_H = 15;

const NAME_PAD_PX = 3;

const FOCUSED_BOX_GAP_PX = 14;

const RING_GAP_PX = 6;

const RING_OPEN_PX = 8;

const RING_WIDTH_PX = 2;

const FOCUS_NAME_FONT = mapFont(620, 14);

const FOCUS_NAME_H = 16;

const LABEL_FADE_TO = 0.4;

const NODE_FADE_TO = 0.28;

const focusNeighbours = (scene: PassportScene, index: number) => {
  const { offsets, neighbours } = scene.adjacency;
  const unique = new Set(neighbours.subarray(offsets[index], offsets[index + 1]));

  unique.delete(index);
  unique.delete(scene.selfIndex);

  return Array.sort(
    unique,
    Order.combine(
      Order.mapInput(Order.number, (node: number) => scene.band[node]),
      Order.reverse(Order.mapInput(Order.number, (node: number) => scene.salience[node])),
    ),
  );
};

export const focusLabelDim = (scene: PassportScene, focus: MapFocusFrame): LabelDim => {
  const { shown, amount } = focus;

  if (shown === null) return () => 1;

  const lit = new Set([shown, ...focusNeighbours(scene, shown)]);
  const litAlpha = 1 - amount;
  const nodeAlpha = lerp({ from: 1, to: NODE_FADE_TO, t: amount });
  const otherAlpha = lerp({ from: 1, to: LABEL_FADE_TO, t: amount });

  return (anchorKey) => {
    if (!anchorKey.startsWith("n")) return otherAlpha;

    return lit.has(Number.parseInt(anchorKey.slice(1), 10)) ? litAlpha : nodeAlpha;
  };
};

interface FocusPassOptions {
  readonly visible: readonly MapVisibleNode[];
  readonly sprites: LabelSprites;
}

interface FocusLink {
  readonly from: MapVisibleNode;
  readonly to: MapVisibleNode;
  readonly delayMs: number;
  readonly placed: LabelBox[];
  readonly sprites: LabelSprites;
}

const drawNeighbourName = (paint: MapPaint, { to, placed, sprites }: FocusLink) => {
  const { theme, scene } = paint;
  const yours = scene.band[to.index] === BAND_MINE;
  const sprite = sprites.get(paint, {
    text: scene.names[to.index],
    font: mapFont(yours ? 560 : 450, 12.5),
    color: yours ? theme.fg : theme.secondary,
    h: NAME_H,
  });

  if (sprite === null) return;

  const w = sprite.width - sprite.pad * 2;
  const y0 = to.y - NAME_H / 2;
  const right = to.x + to.r + NAME_GAP_PX;
  const left = to.x - to.r - NAME_GAP_PX - w;
  const box = [right, left]
    .map((x0) => ({ x0, y0, x1: x0 + w, y1: y0 + NAME_H }))
    .find(
      (trial) =>
        insideViewport(trial, paint.viewport) && !overlapsAny(padBox(trial, NAME_PAD_PX), placed),
    );

  if (box === undefined) return;

  placed.push(box);
  paint.ctx.drawImage(
    sprite.image,
    box.x0 - sprite.pad,
    box.y0 - sprite.pad,
    sprite.width,
    sprite.height,
  );
};

const drawLink = (paint: MapPaint, link: FocusLink) => {
  const { ctx, theme, scene } = paint;
  const { amount, sinceMs } = paint.frame.focus;
  const { from, to, delayMs } = link;
  const grow = EASE_OUT((sinceMs - delayMs) / GROW_MS);

  if (grow <= 0) return true;

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const x0 = from.x + ux * (from.r + EDGE_GAP_PX);
  const y0 = from.y + uy * (from.r + EDGE_GAP_PX);
  const x2 = to.x - ux * (to.r + EDGE_GAP_PX);
  const y2 = to.y - uy * (to.r + EDGE_GAP_PX);
  const x1 = (x0 + x2) / 2 - uy * BEND * length;
  const y1 = (y0 + y2) / 2 + ux * BEND * length;
  const qx1 = lerp({ from: x0, to: x1, t: grow });
  const qy1 = lerp({ from: y0, to: y1, t: grow });
  const qx2 = lerp({ from: qx1, to: lerp({ from: x1, to: x2, t: grow }), t: grow });
  const qy2 = lerp({ from: qy1, to: lerp({ from: y1, to: y2, t: grow }), t: grow });
  const yours = scene.band[to.index] === BAND_MINE;

  ctx.globalAlpha = amount * (yours ? YOURS_LINK_ALPHA : OTHER_LINK_ALPHA);
  ctx.strokeStyle = yours ? theme.yours : theme.secondary;
  ctx.lineWidth = LINK_WIDTH_PX;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(qx1, qy1, qx2, qy2);
  ctx.stroke();

  const land = EASE_OUT((sinceMs - delayMs - LAND_DELAY_MS) / LAND_MS);

  if (land <= 0) return true;

  ctx.globalAlpha = amount * land;
  ctx.beginPath();
  ctx.arc(to.x, to.y, to.r + LANDING_RING_GAP_PX, 0, TAU);
  ctx.stroke();
  drawNeighbourName(paint, link);

  return grow < 1 || land < 1;
};

export const drawFocusLinks = (paint: MapPaint, { visible, sprites }: FocusPassOptions) => {
  const { shown, amount } = paint.frame.focus;

  if (shown === null || amount < MIN_FOCUS) return false;

  const byIndex = new Map(visible.map((node) => [node.index, node]));
  const from = byIndex.get(shown);

  if (from === undefined) return false;

  const nameX = from.x + from.r + RING_GAP_PX + NAME_GAP_PX;
  const placed = [
    boxAround({ x: from.x, y: from.y, r: from.r + FOCUSED_BOX_GAP_PX }),
    {
      x0: nameX,
      y0: from.y - FOCUS_NAME_H / 2,
      x1: nameX + paint.textWidth(paint.scene.names[shown], FOCUS_NAME_FONT),
      y1: from.y + FOCUS_NAME_H / 2,
    },
  ];

  paint.ctx.lineCap = "round";

  const settling = Array.filterMap(focusNeighbours(paint.scene, shown), (node, k) =>
    Option.map(Option.fromNullable(byIndex.get(node)), (to) =>
      drawLink(paint, {
        from,
        to,
        delayMs: STAGGER_MS * Math.min(k, STAGGER_STEPS),
        placed,
        sprites,
      }),
    ),
  );

  paint.ctx.globalAlpha = 1;

  return settling.includes(true);
};

export const drawFocusRing = (paint: MapPaint, { visible, sprites }: FocusPassOptions) => {
  const { ctx, theme, scene } = paint;
  const { shown, amount } = paint.frame.focus;
  const node = visible.find(({ index }) => index === shown);

  if (shown === null || amount < MIN_FOCUS || node === undefined) return;

  const rr = node.r + RING_GAP_PX + RING_OPEN_PX * (1 - amount);

  ctx.globalAlpha = amount;
  ctx.strokeStyle = theme.yours;
  ctx.lineWidth = RING_WIDTH_PX;
  ctx.beginPath();
  ctx.arc(node.x, node.y, rr, 0, TAU);
  ctx.stroke();

  const sprite = sprites.get(paint, {
    text: scene.names[shown],
    font: FOCUS_NAME_FONT,
    color: theme.fg,
    h: FOCUS_NAME_H,
  });

  if (sprite !== null) {
    ctx.drawImage(
      sprite.image,
      node.x + rr + NAME_GAP_PX - sprite.pad,
      node.y - FOCUS_NAME_H / 2 - sprite.pad,
      sprite.width,
      sprite.height,
    );
  }

  ctx.globalAlpha = 1;
};
