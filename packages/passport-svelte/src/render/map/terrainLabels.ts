import type { MapTheme } from "#render/theme.ts";
import type { Terrain, TerrainBand } from "#terrain/types.ts";
import type {
  LabelBox,
  LabelCandidate,
  LabelGuard,
  LabelStore,
  MapPaint,
  MapVisibleNode,
} from "./types";
import { Array, Option } from "effect";
import { BAND_CIRCLES, BAND_MINE, BAND_UNEXPLORED } from "#model/constants.ts";
import { arrival } from "#model/intro.ts";
import { mapFont } from "#render/theme.ts";
import { smoothstep } from "./curves";
import { boxAround } from "./labelBoxes";

const PEAK_ANCHOR_MAX_Z = 2.6;

const PEAK_LABEL_MAX_Z = 2.4;

const PEAK_ANCHOR_INSET_PX = 10;

const PEAK_ANCHOR_R = 3;

const PEAK_LABEL_H = 15;

const NODE_BLOCKER_MIN_R = 4.5;

const RING_BLOCKER_MIN_ALPHA = 0.4;

const FACE_BLOCKER_GAP_PX = 4;

const NAME_BOX_PAD_PX = 8;

const NAME_BOX_TOP_PX = 6;

const NAME_BOX_BOTTOM_PX = 34;

const NAME_FONT = mapFont(700, 18);

type LabelTone = "fg" | "secondary";

interface NodeLabelStyle {
  readonly font: string;
  readonly tone: LabelTone;
  readonly h: number;
}

interface PeakLabelStyle {
  readonly font: string;
  readonly tone: LabelTone;
  readonly dot: keyof Pick<MapTheme, "yours" | "grey">;
}

const NODE_STYLES: ReadonlyMap<number, NodeLabelStyle> = new Map([
  [BAND_MINE, { font: mapFont(560, 13), tone: "fg", h: 15 }],
  [BAND_CIRCLES, { font: mapFont(450, 12), tone: "secondary", h: 14 }],
  [BAND_UNEXPLORED, { font: mapFont(420, 12), tone: "secondary", h: 14 }],
]);

const PEAK_STYLES: Readonly<Record<TerrainBand, PeakLabelStyle>> = {
  1: { font: mapFont(640, 13), tone: "fg", dot: "yours" },
  2: { font: mapFont(450, 12), tone: "secondary", dot: "grey" },
};

export const faceNameBlockers = (paint: MapPaint) => {
  const x = paint.sx(0);
  const y = paint.sy(0);
  const half = paint.textWidth(paint.scene.bearer.name, NAME_FONT) / 2;

  return [
    boxAround({ x, y, r: paint.faceR + FACE_BLOCKER_GAP_PX }),
    {
      x0: x - half - NAME_BOX_PAD_PX,
      y0: y + paint.faceR + NAME_BOX_TOP_PX,
      x1: x + half + NAME_BOX_PAD_PX,
      y1: y + paint.faceR + NAME_BOX_BOTTOM_PX,
    },
  ];
};

interface TerrainLabelsOptions {
  readonly store: LabelStore;
  readonly terrain: Terrain | null;
  readonly visible: readonly MapVisibleNode[];
  readonly ringBoxes: readonly LabelBox[];
  readonly guard: LabelGuard | null;
  readonly faceBlockers: readonly LabelBox[];
  readonly selecting: boolean;
}

const anchorPeaks = (paint: MapPaint, { store, terrain }: TerrainLabelsOptions) => {
  const { width, height } = paint.viewport;

  if (terrain === null || paint.frame.view.z >= PEAK_ANCHOR_MAX_Z) return;

  for (const [k, peak] of terrain.peaks.entries()) {
    const x = paint.sx(peak.x);
    const y = paint.sy(peak.y);
    const inside =
      x > PEAK_ANCHOR_INSET_PX &&
      y > PEAK_ANCHOR_INSET_PX &&
      x < width - PEAK_ANCHOR_INSET_PX &&
      y < height - PEAK_ANCHOR_INSET_PX;

    if (inside) store.anchor(`p${k}`, { x, y, r: PEAK_ANCHOR_R });
  }
};

const peakCandidates = (paint: MapPaint, terrain: Terrain | null) =>
  Array.filterMap(terrain?.peaks ?? [], (peak, k): Option.Option<LabelCandidate> => {
    const style = PEAK_STYLES[peak.band];
    const text = paint.scene.names[peak.node];

    if (text.length === 0 || paint.frame.introMs < peak.appearsAtMs) return Option.none();

    return Option.some({
      key: `p${k}`,
      anchor: `p${k}`,
      text,
      font: style.font,
      color: paint.theme[style.tone],
      h: PEAK_LABEL_H,
      rank: peak.band,
      dot: paint.theme[style.dot],
      cell: false,
    });
  });

const nodeCandidates = (paint: MapPaint, visible: readonly MapVisibleNode[]) => {
  const { scene, theme, frame } = paint;
  const shown = new Uint8Array(scene.count);

  for (const node of visible) shown[node.index] = 1;

  return Array.filterMap(scene.world.priority, (node): Option.Option<LabelCandidate> => {
    const band = scene.band[node];

    if (shown[node] === 0 || scene.names[node].length === 0) return Option.none();
    if (band === BAND_MINE && arrival(scene.world.landAtMs[node], frame.introMs) < 1) {
      return Option.none();
    }

    return Option.map(Option.fromNullable(NODE_STYLES.get(band)), (style) => ({
      key: `n${node}`,
      anchor: `n${node}`,
      text: scene.names[node],
      font: style.font,
      color: theme[style.tone],
      h: style.h,
      rank: band,
    }));
  });
};

export const selectTerrainLabels = (paint: MapPaint, options: TerrainLabelsOptions) => {
  const { store, terrain, visible, ringBoxes, guard, faceBlockers, selecting } = options;
  const { z } = paint.frame.view;

  anchorPeaks(paint, options);

  if (!selecting) return;

  const ringAlpha = 1 - smoothstep({ from: 1.03, to: 1.32, x: z });
  const blockers = [...faceBlockers, ...(ringAlpha > RING_BLOCKER_MIN_ALPHA ? ringBoxes : [])];

  if (z < PEAK_LABEL_MAX_Z) {
    store.select(paint, { candidates: peakCandidates(paint, terrain), blockers, guard });
    return;
  }

  const nodeBlockers = visible.filter(({ r }) => r > NODE_BLOCKER_MIN_R).map(boxAround);

  store.select(paint, {
    candidates: nodeCandidates(paint, visible),
    blockers: [...blockers, ...nodeBlockers],
    guard,
  });
};
