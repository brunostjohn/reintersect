import type { PassportNodeType } from "#types.ts";
import { clampUnit, lerp, smoothstep } from "./curves";

type MorphShape = "circle" | "square" | "diamond" | "triangle";

interface MorphPolygon {
  readonly points: readonly (readonly [number, number])[];
  readonly inscribed: number;
  readonly corner: number;
}

interface IconRadius {
  readonly base: number;
  readonly person: number;
  readonly salience: number;
}

const SHAPE_OF_TYPE: Readonly<Record<PassportNodeType, MorphShape>> = {
  person: "circle",
  project: "square",
  product: "square",
  other: "square",
  document: "diamond",
  repository: "diamond",
  system: "diamond",
  place: "triangle",
  organisation: "triangle",
};

const MORPH_POLYGONS: Readonly<Record<Exclude<MorphShape, "circle">, MorphPolygon>> = {
  square: {
    points: [
      [-0.88, -0.88],
      [0.88, -0.88],
      [0.88, 0.88],
      [-0.88, 0.88],
    ],
    inscribed: 0.88,
    corner: 0.3,
  },
  diamond: {
    points: [
      [0, -1.15],
      [1.15, 0],
      [0, 1.15],
      [-1.15, 0],
    ],
    inscribed: 1.15 / Math.SQRT2,
    corner: 0.12,
  },
  triangle: {
    points: [
      [0, -1.3076],
      [1.1, 0.6424],
      [-1.1, 0.6424],
    ],
    inscribed: 0.6424,
    corner: 0.15,
  },
};

const DOT_RADIUS_BY_BAND = [0.9, 1.6, 1.3, 0.9];

const ICON_RADIUS_BY_BAND: readonly IconRadius[] = [
  { base: 1.1, person: 1.1, salience: 1.8 },
  { base: 2.3, person: 3, salience: 6 },
  { base: 1.9, person: 1.9, salience: 3.6 },
  { base: 1.1, person: 1.1, salience: 1.8 },
];

const MORPH_FROM_Z = 1.7;

const MORPH_TO_Z = 4.6;

const ICON_GROWTH_POWER = 0.42;

const ICON_GROWTH_MAX = 2.3;

const CIRCLE_BELOW_C = 0.001;

const MIN_DISC_RADIUS = 0.1;

const CORNER_CEILING = 0.999;

export const shapeOf = (type: PassportNodeType) => SHAPE_OF_TYPE[type];

export const morphProgress = (z: number) => {
  const zt = clampUnit(Math.log(z / MORPH_FROM_Z) / Math.log(MORPH_TO_Z / MORPH_FROM_Z));

  return {
    zt,
    m: smoothstep({ from: 0, to: 1, x: zt }),
    c: smoothstep({ from: 0.3, to: 1, x: zt }),
    nodesAlpha: 0.25 + 0.75 * smoothstep({ from: 0, to: 0.65, x: zt }),
  };
};

export const dotRadius = (band: number, salience: number) => {
  const base = DOT_RADIUS_BY_BAND[band];

  return base + base * Math.sqrt(salience);
};

interface NodeRadiusOptions {
  readonly band: number;
  readonly person: boolean;
  readonly salience: number;
  readonly z: number;
}

export const nodeRadius = ({ band, person, salience, z }: NodeRadiusOptions) => {
  const icon = ICON_RADIUS_BY_BAND[band];
  const base = person ? icon.person : icon.base;

  return (
    (base + icon.salience * Math.sqrt(salience)) * Math.min(ICON_GROWTH_MAX, z ** ICON_GROWTH_POWER)
  );
};

interface MorphPathOptions {
  readonly shape: MorphShape;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly c: number;
}

export const morphPath = (path: CanvasPath, { shape, x, y, r, c }: MorphPathOptions) => {
  if (shape === "circle" || c <= CIRCLE_BELOW_C) {
    const radius = Math.max(MIN_DISC_RADIUS, r);

    path.moveTo(x - radius, y);
    path.arcTo(x - radius, y - radius, x, y - radius, radius);
    path.arcTo(x + radius, y - radius, x + radius, y, radius);
    path.arcTo(x + radius, y + radius, x, y + radius, radius);
    path.arcTo(x - radius, y + radius, x - radius, y, radius);

    return;
  }

  const { points, inscribed, corner } = MORPH_POLYGONS[shape];
  const scale = r * lerp({ from: 1 / inscribed, to: 1, t: c });
  const reach = inscribed * scale;
  const radius = Math.min(reach * CORNER_CEILING, lerp({ from: reach, to: corner * r, t: c }));
  const [lastX, lastY] = points[points.length - 1];
  const [firstX, firstY] = points[0];
  const startX = x + ((lastX + firstX) / 2) * scale;
  const startY = y + ((lastY + firstY) / 2) * scale;

  path.moveTo(startX, startY);

  for (const [index, [px, py]] of points.entries()) {
    const [qx, qy] = points[(index + 1) % points.length];

    path.arcTo(x + px * scale, y + py * scale, x + qx * scale, y + qy * scale, radius);
  }

  path.lineTo(startX, startY);
};
