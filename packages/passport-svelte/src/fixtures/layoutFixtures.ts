import type { PassportTerritory } from "@reintersect/effect/types/passport";
import type { FixtureNodeDraft, FixtureRandom } from "./types";
import { Array, Order, pipe } from "effect";
import { BAND_RADII, TAU } from "#model/constants.ts";
import { round4 } from "./randomFixtures";

interface LayoutOptions {
  readonly drafts: ReadonlyArray<FixtureNodeDraft>;
  readonly scatteredSlot: number | null;
  readonly random: FixtureRandom;
}

interface PackOptions {
  readonly spans: ReadonlyArray<number>;
  readonly from: number;
  readonly room: number;
  readonly random: FixtureRandom;
}

interface SlotSummary {
  readonly slot: number;
  readonly kind: PassportTerritory["kind"];
  readonly name: string;
  readonly size: number;
  readonly weight: number;
}

const SECTOR_GAP = 0.012;

const MIN_SHARE = 0.03;

const ARC_GAP = 0.002;

const RINGS_PER_BAND = 8;

const AFFINITY_WEIGHT = { mine: 1, circles: 0.25, unexplored: 0 };

const CLUSTER_ORDER = Order.combineAll([
  Order.reverse(Order.mapInput(Order.number, (summary: SlotSummary) => summary.weight)),
  Order.reverse(Order.mapInput(Order.number, (summary: SlotSummary) => summary.size)),
  Order.mapInput(Order.string, (summary: SlotSummary) => summary.name),
]);

export const normalizeAngle = (angle: number) => ((angle % TAU) + TAU) % TAU;

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0);

const summarise = (members: ReadonlyArray<FixtureNodeDraft>, scatteredSlot: number | null) => {
  const top = members.reduce((best, draft) => (draft.salience > best.salience ? draft : best));

  return {
    slot: top.slot,
    kind: top.slot === scatteredSlot ? "scattered" : "cluster",
    name: top.name,
    size: members.length,
    weight: sum(members.map((draft) => AFFINITY_WEIGHT[draft.band])),
  } satisfies SlotSummary;
};

const pack = ({ spans, from, room, random }: PackOptions) => {
  const gap = Math.min(ARC_GAP, room / (spans.length + 1));
  const scale = Math.min(1, Math.max(0, room - spans.length * gap) / sum(spans));
  const scaled = spans.map((span) => span * scale);
  const free = Math.max(0, room - sum(scaled) - spans.length * gap);
  const weights = Array.makeBy(spans.length + 1, () => random.next() + 0.05);
  const spanBefore = Array.scan(scaled, 0, (total, span) => total + span);
  const weightBefore = Array.scan(weights, 0, (total, weight) => total + weight);
  const weightTotal = sum(weights);

  return scaled.map((span, index) => ({
    angle:
      from +
      spanBefore[index] +
      index * gap +
      (free * weightBefore[index + 1]) / weightTotal +
      span / 2,
    span,
  }));
};

const ringRadius = (draft: FixtureNodeDraft) => {
  const [inner, outer] = BAND_RADII[draft.band];
  const depth = Math.min(0.999, 0.35 * (1 - draft.salience) + 0.65 * draft.depth);
  const ring = Math.floor(depth * RINGS_PER_BAND);

  return round4(inner + (ring / (RINGS_PER_BAND - 1)) * (outer - inner));
};

export const layoutFixture = ({ drafts, scatteredSlot, random }: LayoutOptions) => {
  const summaries = Object.values(Array.groupBy(drafts, (draft) => String(draft.slot))).map(
    (members) => summarise(members, scatteredSlot),
  );
  const ordered = [
    ...pipe(
      summaries.filter((summary) => summary.kind === "cluster"),
      Array.sort(CLUSTER_ORDER),
    ),
    ...summaries.filter((summary) => summary.kind === "scattered"),
  ];
  const shares = ordered.map((summary) => Math.max(summary.size / drafts.length, MIN_SHARE));
  const available = TAU - ordered.length * SECTOR_GAP;
  const widths = shares.map((share) => (share / sum(shares)) * available);
  const first = normalizeAngle(-Math.PI / 4 - widths[0] / 2);
  const starts = Array.scan(widths, first, (start, width) => start + width + SECTOR_GAP);
  const totalWeight = sum(ordered.map((summary) => summary.weight));
  const territoryOf: Readonly<Record<number, number>> = Object.fromEntries(
    ordered.map((summary, id) => [summary.slot, id]),
  );

  const territories = ordered.map((summary, id) => ({
    id,
    kind: summary.kind,
    name: summary.name,
    angleStart: round4(starts[id]),
    angleEnd: round4(starts[id] + widths[id]),
    size: summary.size,
    affinity: totalWeight === 0 ? 0 : round4(summary.weight / totalWeight),
  }));

  const rings = Array.groupBy(
    drafts,
    (draft) => `${draft.slot}:${draft.band}:${ringRadius(draft)}`,
  );
  const nodes = Object.values(rings).flatMap((members) => {
    const territory = territoryOf[members[0].slot];
    const width = widths[territory];
    const pad = Math.min(0.01, 0.1 * width);
    const sorted = [...members].sort((left, right) => left.order - right.order);
    const spans = sorted.map((draft) =>
      Math.min(0.004 + 0.05 * draft.salience ** 1.5, 0.6 * width),
    );
    const packed = pack({ spans, from: starts[territory] + pad, room: width - 2 * pad, random });

    return sorted.map((draft, index) => {
      const { depth: _depth, order: _order, slot: _slot, ...node } = draft;

      return {
        ...node,
        territory,
        angle: round4(packed[index].angle),
        radius: ringRadius(draft),
        span: round4(packed[index].span),
      };
    });
  });

  return { territories, nodes, selfAngle: round4(starts[0] + widths[0] / 2) };
};
