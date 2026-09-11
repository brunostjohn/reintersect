import type { PebbleTransform } from "$lib/components/homepage/closing-sculpture/types";
import type { ScatterOffset } from "./types";
import { SCULPTURE_DURATION_MS } from "$lib/components/homepage/closing-sculpture/geometry";

export const SCATTER_SETTLE_MS = SCULPTURE_DURATION_MS;
export const SCATTER_STAGGER_MS = 24;

export const SCATTER_OFFSETS: readonly ScatterOffset[] = [
  { dx: -44, dy: -22, rotate: -9 },
  { dx: 14, dy: -52, rotate: 7 },
  { dx: 20, dy: -62, rotate: -11 },
  { dx: -52, dy: 10, rotate: 12 },
  { dx: -26, dy: 48, rotate: -8 },
  { dx: 34, dy: -50, rotate: 9 },
  { dx: -20, dy: 62, rotate: 10 },
  { dx: 36, dy: 44, rotate: -13 },
  { dx: 22, dy: 40, rotate: 6 },
  { dx: -40, dy: 22, rotate: 8 },
];

export const SCATTER_SCENE: readonly PebbleTransform[] = SCATTER_OFFSETS.map(
  ({ dx, dy, rotate }, index) => ({
    x: dx,
    y: -dy,
    z: 18 + Math.sin(index * 2.1) * 22,
    rotationX: Math.sin(index * 1.8) * 0.16,
    rotationY: Math.cos(index * 2.4) * 0.2,
    rotationZ: (-rotate * Math.PI) / 180,
  }),
);
