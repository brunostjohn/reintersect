import type { MapFocusFrame } from "#render/frame.ts";
import type { PassportScene, SceneClusters } from "#types.ts";
import type { LodFrame, MapPaint } from "./types";
import { buildClusters } from "#model/clusters.ts";
import { BAND_MINE, PERSON_TYPE_INDEX } from "#model/constants.ts";
import { arrival } from "#model/intro.ts";
import { lerp, smoothstep } from "./curves";
import { dotRadius, morphProgress, nodeRadius } from "./morph";

const NODE_GAP_PX = 4.5;

const NODE_GAP_SHARE = 1.15;

const LINK_GAP_PX = 16;

const OFF_SCREEN_SPAN_PX = 120;

const FADE_FROM = 0.6;

interface Growth {
  readonly perDoubling: number;
  readonly max: number;
}

const SCALE_GROWTH: Growth = { perDoubling: 0.16, max: 1.9 };

const DENSITY_GROWTH: Growth = { perDoubling: 0.18, max: 2 };

const BUNDLE_GROWTH: Growth = { perDoubling: 0.3, max: 2.6 };

const grow = (weight: number, { perDoubling, max }: Growth) =>
  Math.min(max, 1 + perDoubling * Math.log2(Math.max(1, weight)));

export const clusterScale = (weight: number) => grow(weight, SCALE_GROWTH);

export const clusterDensity = (weight: number) => grow(weight, DENSITY_GROWTH);

export const bundleWidth = (weight: number) => grow(weight, BUNDLE_GROWTH);

interface Fold {
  readonly landed: number;
  readonly apart: number;
  readonly need: number;
}

const standing = ({ landed, apart, need }: Fold) =>
  1 - landed * (1 - smoothstep({ from: FADE_FROM * need, to: need, x: apart }));

const keptBy = ({ shown, keep, amount }: MapFocusFrame, index: number) =>
  shown !== null && (index === shown || keep?.[index] === 1) ? amount : 0;

interface RadiusZoom {
  readonly z: number;
  readonly m: number;
}

interface LodSlot {
  clusters: SceneClusters | null;
}

export const createLod = (scene: PassportScene) => {
  const { count, band, salience, type, world } = scene;
  const { priority, landAtMs } = world;
  const last = priority.length - 1;
  const slot: LodSlot = { clusters: null };
  const frame: LodFrame = {
    radius: new Float32Array(count),
    show: new Float32Array(count),
    weight: new Float32Array(count),
    linkShow: new Float32Array(count),
    linkWeight: new Float32Array(count),
  };

  const clusters = () => {
    slot.clusters ??= buildClusters(scene);

    return slot.clusters;
  };

  const restRadius = (index: number, { z, m }: RadiusZoom) => {
    const dot = m < 1 ? dotRadius(band[index], salience[index]) : 0;

    if (m <= 0) return dot;

    const icon = nodeRadius({
      band: band[index],
      person: type[index] === PERSON_TYPE_INDEX,
      salience: salience[index],
      z,
    });

    return lerp({ from: dot, to: icon, t: m });
  };

  const measure = ({ frame: { view, introMs } }: MapPaint) => {
    const zoom = { z: view.z, m: morphProgress(view.z).m };

    for (const index of priority) {
      const mine = band[index] === BAND_MINE;
      const mass = mine ? arrival(landAtMs[index], introMs) : 1;

      frame.radius[index] = restRadius(index, zoom);
      frame.weight[index] = mass;
      frame.linkWeight[index] = mine ? mass : 0;
    }
  };

  const linkGap = (paint: MapPaint, index: number) => {
    const { width, height } = paint.viewport;
    const x = paint.sx(world.x[index]);
    const y = paint.sy(world.y[index]);
    const outside = Math.hypot(Math.max(0, -x, x - width), Math.max(0, -y, y - height));

    return LINK_GAP_PX * (1 + outside / OFF_SCREEN_SPAN_PX);
  };

  const separate = (paint: MapPaint, { parent, gap }: SceneClusters) => {
    const { scale } = paint;

    for (const index of priority) {
      const above = parent[index];

      if (above < 0) {
        frame.show[index] = 1;
        frame.linkShow[index] = 1;
        continue;
      }

      const apart = gap[index] * scale;
      const need = Math.max(
        NODE_GAP_PX,
        NODE_GAP_SHARE * (frame.radius[index] + frame.radius[above]),
      );
      const kept = keptBy(paint.frame.focus, index);

      frame.show[index] = Math.max(kept, standing({ landed: frame.weight[above], apart, need }));

      if (band[index] !== BAND_MINE) {
        frame.linkShow[index] = 0;
        continue;
      }

      const linkNeed = linkGap(paint, index);
      const linkStanding = standing({ landed: frame.linkWeight[above], apart, need: linkNeed });

      frame.linkShow[index] = Math.min(frame.show[index], Math.max(kept, linkStanding));
    }
  };

  const fold = ({ parent }: SceneClusters) => {
    for (const position of priority.keys()) {
      const index = priority[last - position];
      const above = parent[index];

      if (above < 0) continue;

      frame.weight[above] += frame.weight[index] * (1 - frame.show[index]);
      frame.linkWeight[above] += frame.linkWeight[index] * (1 - frame.linkShow[index]);
    }
  };

  return {
    prepare: clusters,
    step: (paint: MapPaint) => {
      const built = clusters();

      measure(paint);
      separate(paint, built);
      fold(built);

      return frame;
    },
  };
};
