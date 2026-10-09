import type { PassportNode, PassportTerritory } from "#schema/passport";
import type { PassportGraphNode, PassportTerritoryGroup } from "./types";
import { Array, HashMap, Number, Option, pipe, Record } from "effect";
import {
  PASSPORT_BAND_RADII,
  PASSPORT_DEPTH_JITTER_WEIGHT,
  PASSPORT_DEPTH_SALIENCE_WEIGHT,
  PASSPORT_FLOAT_DECIMALS,
  PASSPORT_PRIMARY_ANGLE,
  PASSPORT_SECTOR_GAP,
  PASSPORT_SECTOR_MIN_SHARE,
  PASSPORT_SECTOR_PAD,
  PASSPORT_SECTOR_PAD_SHARE,
  PASSPORT_SPAN_BASE,
  PASSPORT_SPAN_MAX_SECTOR_SHARE,
  PASSPORT_SPAN_SALIENCE_EXPONENT,
  PASSPORT_SPAN_SALIENCE_SCALE,
  PASSPORT_THICKNESS_BASE,
  PASSPORT_THICKNESS_SALIENCE_SCALE,
} from "./constants";
import { nodeRandom, unitHash } from "./random";
import { relax } from "./relaxation";

const FULL_TURN = 2 * Math.PI;

const EMPTY_SECTOR = { start: 0, width: 0, pad: 0 };

const normaliseAngle = (angle: number) => ((angle % FULL_TURN) + FULL_TURN) % FULL_TURN;

const sectorsOf = (groups: ReadonlyArray<PassportTerritoryGroup>) => {
  const total = Number.sumAll(Array.map(groups, (group) => group.size));
  const shares = Array.map(groups, (group) =>
    Math.max(total === 0 ? 0 : group.size / total, PASSPORT_SECTOR_MIN_SHARE),
  );
  const shareTotal = Number.sumAll(shares);
  const available = FULL_TURN - groups.length * PASSPORT_SECTOR_GAP;
  const widths = Array.map(shares, (share) => (share / shareTotal) * available);
  const first = Option.match(Array.head(widths), {
    onNone: () => 0,
    onSome: (width) => normaliseAngle(PASSPORT_PRIMARY_ANGLE - width / 2),
  });
  const starts = Array.scan(widths, first, (start, width) => start + width + PASSPORT_SECTOR_GAP);

  return Array.zipWith(widths, starts, (width, start) => ({
    start,
    width,
    pad: Math.min(PASSPORT_SECTOR_PAD, PASSPORT_SECTOR_PAD_SHARE * width),
  }));
};

const round = (value: number) => Number.round(value, PASSPORT_FLOAT_DECIMALS);

interface LayoutPassportOptions {
  readonly nodes: Array.NonEmptyReadonlyArray<PassportGraphNode>;
  readonly groups: ReadonlyArray<PassportTerritoryGroup>;
  readonly territoryOf: HashMap.HashMap<string, number>;
  readonly seed: number;
}

export const layoutPassport = ({ nodes, groups, territoryOf, seed }: LayoutPassportOptions) => {
  const sectors = sectorsOf(groups);
  const territoryIndex = Array.map(nodes, (node) =>
    Option.getOrElse(HashMap.get(territoryOf, node.id), () => 0),
  );
  const sectorAt = (index: number) =>
    Option.getOrElse(Array.get(sectors, territoryIndex[index]), () => EMPTY_SECTOR);
  const random = Array.map(nodes, (node) => nodeRandom(seed, node.id));
  const angle = new Float64Array(nodes.length);
  const radius = new Float64Array(nodes.length);
  const span = new Float64Array(nodes.length);
  const thickness = new Float64Array(nodes.length);

  const limits = Array.map(nodes, (node, index) => {
    const sector = sectorAt(index);
    const band = node.band === "self" ? { min: 0, max: 0 } : PASSPORT_BAND_RADII[node.band];

    return {
      radiusMin: band.min,
      radiusMax: band.max,
      angleMin: sector.start + sector.pad,
      angleMax: sector.start + sector.width - sector.pad,
    };
  });

  for (const [index, node] of nodes.entries()) {
    if (node.band === "self") continue;

    const sector = sectorAt(index);
    const { radiusMin, radiusMax } = limits[index];
    const depth = Number.clamp(
      PASSPORT_DEPTH_SALIENCE_WEIGHT * (1 - node.salience) +
        PASSPORT_DEPTH_JITTER_WEIGHT * random[index](),
      { minimum: 0, maximum: 1 },
    );

    radius[index] = radiusMin + depth * (radiusMax - radiusMin);
    span[index] = Math.min(
      PASSPORT_SPAN_BASE +
        PASSPORT_SPAN_SALIENCE_SCALE * node.salience ** PASSPORT_SPAN_SALIENCE_EXPONENT,
      PASSPORT_SPAN_MAX_SECTOR_SHARE * sector.width,
    );
    thickness[index] = PASSPORT_THICKNESS_BASE + PASSPORT_THICKNESS_SALIENCE_SCALE * node.salience;
    angle[index] =
      sector.start +
      sector.pad +
      unitHash(`angle\u001f${node.id}`) * (sector.width - 2 * sector.pad);
  }

  relax({
    ids: Array.map(nodes, (node) => node.id),
    angle,
    radius,
    span,
    thickness,
    salience: Float64Array.from(nodes, (node) => node.salience),
    limits,
    random,
    groups: pipe(
      Array.filter(Array.range(0, nodes.length - 1), (index) => nodes[index].band !== "self"),
      Array.groupBy((index) => `${territoryIndex[index]}\u001f${nodes[index].band}`),
      Record.values,
    ),
  });

  const selfAngle = Option.match(Array.head(sectors), {
    onNone: () => normaliseAngle(PASSPORT_PRIMARY_ANGLE),
    onSome: (sector) => sector.start + sector.width / 2,
  });

  const territories = Array.map(
    Array.zip(groups, sectors),
    ([group, sector], id) =>
      ({
        id,
        kind: group.kind,
        name: group.name,
        angleStart: round(sector.start),
        angleEnd: round(sector.start + sector.width),
        size: group.size,
        affinity: group.affinity,
      }) satisfies PassportTerritory,
  );
  const placed = Array.map(
    nodes,
    (node, index) =>
      ({
        id: node.id,
        name: node.name,
        type: node.type,
        band: node.band,
        angle: round(node.band === "self" ? selfAngle : angle[index]),
        radius: round(radius[index]),
        span: round(span[index]),
        salience: node.salience,
        territory: territoryIndex[index],
        firstSeenAt: node.firstSeenAt,
        memberId: node.memberId,
        avatar: node.avatar,
      }) satisfies PassportNode,
  );

  return { territories, nodes: placed };
};
