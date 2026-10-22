// i18n-ignore-file: builds SVG markup for the OG renderer, no user-visible copy
import type { Passport, PassportBand } from "@reintersect/effect/types/passport";
import type { PassportScene } from "@reintersect/passport-svelte";
import { toScene } from "@reintersect/passport-svelte";
import { Array, Encoding, Option } from "effect";

export const PASSPORT_OG_MAP_SIZE = 500;

export const PASSPORT_OG_COLUMN_WIDTH = 540;

const CENTRE = PASSPORT_OG_MAP_SIZE / 2;

const WORLD_SCALE = 212;

const RING_RADIUS = 1.08;

const RING_INSET = 0.012;

const LONGEST_ARC = Math.PI * 2 - 0.002;

const HAIRLINE_WIDTH = 2;

const ARC_BASE_WIDTH = 3;

const ARC_SHARE_WIDTH = 29;

const YOURS = "#9068f7";

const HAIRLINE = "#3f3f46";

const DOT_RADIUS: Readonly<Record<Exclude<PassportBand, "self">, number>> = {
  mine: 2.6,
  circles: 2.1,
  unexplored: 1.4,
};

const DOT_LAYERS = [
  { band: "unexplored", color: "#3a3a40" },
  { band: "circles", color: "#5b5b63" },
  { band: "mine", color: YOURS },
] as const;

type DotLayer = (typeof DOT_LAYERS)[number];

interface MapSource {
  readonly nodes: Passport["nodes"];
  readonly world: PassportScene["world"];
}

interface DotPathOptions {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

const round = (value: number) => Math.round(value * 10) / 10;

const pixel = (world: number) => round(CENTRE + world * WORLD_SCALE);

const svgPath = (d: string, paint: string) => (d === "" ? "" : `<path d="${d}" ${paint}/>`);

const dotPath = ({ x, y, radius }: DotPathOptions) => {
  const r = round(radius);

  return `M${round(x - r)} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
};

const ringPoint = (angle: number) => {
  const radius = RING_RADIUS * WORLD_SCALE;

  return `${round(CENTRE + radius * Math.cos(angle))} ${round(CENTRE + radius * Math.sin(angle))}`;
};

const arcPath = ({ start, end }: PassportScene["world"]["territories"][number]) => {
  const from = start + RING_INSET;
  const span = Math.min(end - RING_INSET - from, LONGEST_ARC);
  const radius = round(RING_RADIUS * WORLD_SCALE);

  if (span <= 0) return "";

  return `M${ringPoint(from)}A${radius} ${radius} 0 ${span > Math.PI ? 1 : 0} 1 ${ringPoint(from + span)}`;
};

const dotLayer = ({ nodes, world }: MapSource, { band, color }: DotLayer) =>
  svgPath(
    Array.join(
      Array.filterMap(nodes, (node, index) =>
        node.band === band
          ? Option.some(
              dotPath({
                x: pixel(world.x[index]),
                y: pixel(world.y[index]),
                radius: DOT_RADIUS[band] * (1 + Math.sqrt(node.salience)),
              }),
            )
          : Option.none(),
      ),
      "",
    ),
    `fill="${color}"`,
  );

const yoursArc = (world: PassportScene["world"]) =>
  Array.filterMap(world.territories, (territory) =>
    territory.mine > 0
      ? Option.some(
          svgPath(
            arcPath(territory),
            `fill="none" stroke="${YOURS}" stroke-width="${round(ARC_BASE_WIDTH + (ARC_SHARE_WIDTH * territory.mine) / world.maxMine)}"`,
          ),
        )
      : Option.none(),
  );

export const passportOgMap = (passport: Passport) => {
  const { world } = toScene(passport);
  const source = { nodes: passport.nodes, world };
  const svg = Array.join(
    [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${PASSPORT_OG_MAP_SIZE}" height="${PASSPORT_OG_MAP_SIZE}" viewBox="0 0 ${PASSPORT_OG_MAP_SIZE} ${PASSPORT_OG_MAP_SIZE}">`,
      ...Array.map(DOT_LAYERS, (layer) => dotLayer(source, layer)),
      svgPath(
        Array.join(Array.map(world.territories, arcPath), ""),
        `fill="none" stroke="${HAIRLINE}" stroke-width="${HAIRLINE_WIDTH}"`,
      ),
      ...yoursArc(world),
      "</svg>",
    ],
    "",
  );

  return `data:image/svg+xml;base64,${Encoding.encodeBase64(svg)}`;
};
