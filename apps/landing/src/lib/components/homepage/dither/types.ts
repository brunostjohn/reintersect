import type { Picture } from "@sveltejs/enhanced-img";

export type DitherInk = readonly [number, number, number, number];

export type DitherPattern = "bayer8" | "bayer4" | "lines" | "dots";

export interface DitherFind {
  x: number;
  strength: number;
}

export interface DitherFindShape {
  width: number;
  gain: number;
}

export interface DitherPreset {
  cell: number;
  pattern: DitherPattern;
  origin: number;
  radius: readonly [number, number];
  feather: number;
  idle: number;
  noiseScale: number;
  drift: readonly [number, number];
  speed: number;
  gain: number;
  bright: number;
  inkDeep: DitherInk;
  inkBright: DitherInk;
  find?: DitherFindShape;
}

export interface DitherRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DitherFrame {
  elapsedMs: number;
  width: number;
  height: number;
  pixelRatio: number;
  intensity: number;
  order: number;
  find: DitherFind | null;
  frame: DitherRect;
  avoid: readonly DitherRect[];
}

export interface DitherProgram {
  render: (frame: DitherFrame) => void;
  dispose: () => void;
}

export interface DitherController {
  setLit: (lit: boolean) => void;
  setSuspended: (suspended: boolean) => void;
  setOrder: (order: number) => void;
  setFind: (find: DitherFind | null) => void;
  destroy: () => void;
}

export interface DitherPictureSource {
  kind: "picture";
  picture: Picture;
  sizes: string;
}

export type DitherImageSource = DitherPictureSource | { kind: "flat" };

export type DitherImageMotion = "light" | "static";

export interface DitherImagePreset {
  cell: number;
  pattern: DitherPattern;
  black: number;
  white: number;
  gamma: number;
  gain: number;
  breath: number;
  bright: number;
  high: number;
  rest: readonly [number, number];
  lightRadius: number;
  lightGain: number;
  lens: number;
  lensCore: number;
  haloRadius: number;
  noiseScale: number;
  drift: readonly [number, number];
  speed: number;
  ground: DitherInk;
  inkDeep: DitherInk;
  inkBright: DitherInk;
  inkHigh: DitherInk;
}

export interface DitherImagePoint {
  x: number;
  y: number;
}

export interface DitherLensRadii {
  outer: number;
  core: number;
}

export interface DitherImageFrame {
  elapsedMs: number;
  width: number;
  height: number;
  extent: number;
  pixelRatio: number;
  light: DitherImagePoint;
  lensCore: number;
  open: number;
}

export interface DitherImageProgram {
  render: (frame: DitherImageFrame) => void;
  dispose: () => void;
}

export interface DitherImageController {
  setSuspended: (suspended: boolean) => void;
  destroy: () => void;
}
