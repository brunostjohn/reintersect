import type { DitherImagePreset } from "./types";
import { ink } from "./inks";

export const DITHER_IMAGE_PRESETS = {
  portrait: {
    cell: 2,
    pattern: "bayer8",
    black: 0.08,
    white: 0.92,
    gamma: 1.1,
    gain: 1,
    breath: 0.86,
    bright: 0.3,
    high: 0.62,
    rest: [0.35, 0.25],
    lightRadius: 0.85,
    lightGain: 0.45,
    lens: 0.38,
    lensCore: 0.3,
    haloRadius: 0.34,
    noiseScale: 1 / 220,
    drift: [0.012, 0.024],
    speed: 0.6,
    ground: ink("#09090b", 1),
    inkDeep: ink("#773aed", 1),
    inkBright: ink("#b99cf9", 1),
    inkHigh: ink("#eeedef", 1),
  },
} satisfies Record<string, DitherImagePreset>;

export type DitherImagePresetName = keyof typeof DITHER_IMAGE_PRESETS;
