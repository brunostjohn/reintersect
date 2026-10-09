import type { Passport } from "@reintersect/effect/types/passport";
import { Array, Number, Option, pipe } from "effect";
import { BAND_INDEX, BAND_MINE, BAND_SELF, DAY_MS } from "./constants";
import { LAND_FROM_MS, LAND_SPAN_MS } from "./intro";

const TOP_TERRITORY_ANGLE = -0.78 * Math.PI;

const BAND_SPANS = [
  [0.25, 0.6],
  [0.66, 0.82],
  [0.86, 0.98],
] as const;

const RANK_WEIGHT = 0.55;

const DAY_WEIGHT = 0.45;

const midOf = (territory: Passport["territories"][number]) =>
  (territory.angleStart + territory.angleEnd) / 2;

const fraction = (part: number, whole: number) =>
  pipe(
    Number.divide(part, whole),
    Option.getOrElse(() => 0),
  );

interface PlacementOptions {
  readonly nodes: Passport["nodes"];
  readonly band: Uint8Array;
  readonly rotation: number;
}

const placeNodes = ({ nodes, band, rotation }: PlacementOptions) => {
  const radius = Float64Array.from(nodes, (node) => node.radius);
  const ranges = BAND_SPANS.map((_, slot) =>
    radius.reduce(
      (range, value, index) =>
        band[index] === slot + 1
          ? { lo: Math.min(range.lo, value), hi: Math.max(range.hi, value) }
          : range,
      { lo: Infinity, hi: -Infinity },
    ),
  );
  const x = new Float32Array(nodes.length);
  const y = new Float32Array(nodes.length);

  for (const [index, node] of nodes.entries()) {
    if (band[index] === BAND_SELF) continue;

    const [from, to] = BAND_SPANS[band[index] - 1];
    const { lo, hi } = ranges[band[index] - 1];
    const reach = from + (to - from) * ((node.radius - lo) / (hi - lo || 1));

    x[index] = reach * Math.cos(node.angle + rotation);
    y[index] = reach * Math.sin(node.angle + rotation);
  }

  return { x, y };
};

interface LandingOptions {
  readonly count: number;
  readonly mine: Uint32Array;
  readonly day: Float32Array;
}

const landingTimes = ({ count, mine, day }: LandingOptions) => {
  const landAtMs = new Float32Array(count);
  const last = mine.length - 1;
  const firstDay = day[mine[0]];
  const daySpan = day[mine[last]] - firstDay;

  for (const [rank, index] of mine.entries()) {
    const byRank = fraction(rank, last);
    const byDay = fraction(day[index] - firstDay, daySpan);

    landAtMs[index] = LAND_FROM_MS + LAND_SPAN_MS * (RANK_WEIGHT * byRank + DAY_WEIGHT * byDay);
  }

  return landAtMs;
};

interface TerritoryOptions {
  readonly territories: Passport["territories"];
  readonly rotation: number;
  readonly territory: Uint16Array;
  readonly mine: Uint32Array;
  readonly others: Uint32Array;
}

const tally = (members: Uint32Array, territory: Uint16Array) =>
  members.reduce(
    (counts, index) => counts.set(territory[index], (counts.get(territory[index]) ?? 0) + 1),
    new Map<number, number>(),
  );

const toWorldTerritories = ({
  territories,
  rotation,
  territory,
  mine,
  others,
}: TerritoryOptions) => {
  const mineIn = tally(mine, territory);
  const totalIn = tally(others, territory);

  return territories.map((entry) => ({
    id: entry.id,
    start: entry.angleStart + rotation,
    end: entry.angleEnd + rotation,
    mid: midOf(entry) + rotation,
    mine: mineIn.get(entry.id) ?? 0,
    total: totalIn.get(entry.id) ?? 0,
  }));
};

export const toSceneWorld = ({ nodes, territories, timeline }: Passport) => {
  const band = Uint8Array.from(nodes, (node) => BAND_INDEX[node.band]);
  const salience = Float32Array.from(nodes, (node) => node.salience);
  const territory = Uint16Array.from(nodes, (node) => node.territory);
  const day = Float32Array.from(nodes, (node) =>
    Math.round((node.firstSeenAt - timeline.startAt) / DAY_MS),
  );
  const rotation =
    TOP_TERRITORY_ANGLE -
    pipe(
      Array.head(territories),
      Option.map(midOf),
      Option.getOrElse(() => 0),
    );

  const nodeIndices = Uint32Array.from(band.keys());
  const mine = nodeIndices
    .filter((index) => band[index] === BAND_MINE)
    .sort(
      (left, right) => day[left] - day[right] || salience[right] - salience[left] || left - right,
    );
  const others = nodeIndices.filter((index) => band[index] > BAND_SELF);
  const priority = others
    .slice()
    .sort(
      (left, right) => band[left] - band[right] || salience[right] - salience[left] || left - right,
    );

  const worldTerritories = toWorldTerritories({ territories, rotation, territory, mine, others });

  return {
    ...placeNodes({ nodes, band, rotation }),
    day,
    mine,
    others,
    priority,
    landAtMs: landingTimes({ count: nodes.length, mine, day }),
    territories: worldTerritories,
    maxMine: Math.max(1, ...worldTerritories.map((entry) => entry.mine)),
  };
};
