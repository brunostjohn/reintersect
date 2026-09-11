export type StandinInk = "deep" | "bright";

export interface StandinLayer {
  ink: StandinInk;
  level: number;
  radius: number;
}

export const STANDIN_DEEP_LEVELS = 12;
export const STANDIN_BRIGHT_LEVELS = 3;
export const STANDIN_DENSITY_SCALE = 0.75;
export const STANDIN_BRIGHT_OFFSET = 0.55;
const LEVEL_STEP = 1 / 16;
const CELLS_PER_LEVEL = 4;
const GLOW_EXPONENT = 1.4;
const QUADRANT_ORDER = [0, 2, 3, 1];

export const bayer8 = (x: number, y: number): number => {
  const rank = (size: number, column: number, row: number): number =>
    size === 1
      ? 0
      : ((size * size) / 4) * QUADRANT_ORDER[(row % 2) * 2 + (column % 2)] +
        rank(size / 2, Math.floor(column / 2), Math.floor(row / 2));

  return rank(8, x, y);
};

const cells = Array.from({ length: 64 }, (_, index) => ({
  x: index % 8,
  y: Math.floor(index / 8),
  value: bayer8(index % 8, Math.floor(index / 8)),
}));

export const tilePath = (level: number) =>
  cells
    .filter(
      ({ value }) => value >= (level - 1) * CELLS_PER_LEVEL && value < level * CELLS_PER_LEVEL,
    )
    .map(({ x, y }) => `M${x} ${y}h1v1H${x}z`)
    .join("");

export const tileDataUri = (level: number) =>
  `url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%278%27 height=%278%27 shape-rendering=%27crispEdges%27%3E%3Cpath d=%27${tilePath(level)}%27/%3E%3C/svg%3E")`;

const smoothstep = (r: number) => r * r * (3 - 2 * r);

export const ringRadius = (density: number, scale = STANDIN_DENSITY_SCALE) => {
  const glow = (density / scale) ** (1 / GLOW_EXPONENT);
  if (glow >= 1) return 0;

  const target = 1 - glow;
  const bisect = (low: number, high: number, steps: number): number => {
    if (steps === 0) return (low + high) / 2;

    const middle = (low + high) / 2;
    return smoothstep(middle) < target
      ? bisect(middle, high, steps - 1)
      : bisect(low, middle, steps - 1);
  };

  return Math.round(bisect(0, 1, 60) * 10_000) / 100;
};

export const STANDIN_LAYERS: readonly StandinLayer[] = [
  ...Array.from({ length: STANDIN_DEEP_LEVELS }, (_, index) => ({
    ink: "deep" as const,
    level: index + 1,
    radius: ringRadius((index + 0.5) * LEVEL_STEP),
  })),
  ...Array.from({ length: STANDIN_BRIGHT_LEVELS }, (_, index) => ({
    ink: "bright" as const,
    level: index + 1,
    radius: ringRadius(STANDIN_BRIGHT_OFFSET + (index + 0.5) * LEVEL_STEP),
  })),
];
