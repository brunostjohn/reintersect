import type { DitherFindShape, DitherPreset } from "./types";
import { ink } from "./inks";

export { inkToCss } from "./inks";

const FIND_PATCH: DitherFindShape = { width: 0.21, gain: 1.15 };

const scene = (preset: Partial<DitherPreset>): DitherPreset => ({
  cell: 2,
  pattern: "bayer8",
  origin: 0.5,
  radius: [0.56, 0.42],
  feather: 48,
  idle: 0.22,
  noiseScale: 1 / 220,
  drift: [0.012, 0.024],
  speed: 0.6,
  gain: 0.8,
  bright: 0.55,
  inkDeep: ink("#8c65f0", 0.62),
  inkBright: ink("#b99cf9", 0.8),
  ...preset,
});

export const DITHER_PRESETS = {
  hero: {
    cell: 2,
    pattern: "bayer8",
    origin: 0.5,
    radius: [0.56, 0.42],
    feather: 56,
    idle: 1,
    noiseScale: 1 / 260,
    drift: [0.015, 0.03],
    speed: 1,
    gain: 0.85,
    bright: 0.55,
    inkDeep: ink("#8c65f0", 0.62),
    inkBright: ink("#b99cf9", 0.8),
  },
  knows: scene({ find: FIND_PATCH }),
  waiting: scene({
    pattern: "lines",
    inkDeep: ink("#9068f7", 0.62),
    inkBright: ink("#b99cf9", 0.8),
  }),
  decision: scene({
    pattern: "bayer4",
    inkDeep: ink("#773aed", 0.72),
    inkBright: ink("#9068f7", 0.85),
  }),
  agent: scene({
    pattern: "dots",
    inkDeep: ink("#7c80eb", 0.68),
    inkBright: ink("#b99cf9", 0.8),
  }),
  remembers: scene({ find: FIND_PATCH }),
  calls: scene({ pattern: "lines", find: FIND_PATCH }),
} satisfies Record<string, DitherPreset>;

export type DitherPresetName = keyof typeof DITHER_PRESETS;
