import type { DitherImagePoint, DitherImagePreset, DitherLensRadii } from "./types";
import { DITHER_LENS_EASE_MS, DITHER_LIGHT_CHASE_MS } from "./constants";

export const DITHER_LENS_TOLERANCE = 0.02;
export const DITHER_LIGHT_SETTLE_PX = 0.5;
export const DITHER_LENS_PROPERTIES = [
  "--dither-light-x",
  "--dither-light-y",
  "--dither-lens",
  "--dither-lens-core",
  "--dither-open",
];

interface LensRadiiOptions {
  preset: DitherImagePreset;
  width: number;
  height: number;
  open: number;
}

export const lensRadii = ({ preset, width, height, open }: LensRadiiOptions): DitherLensRadii => {
  const scale = Math.max(width, height) * open;

  return { outer: preset.lens * scale, core: preset.lensCore * scale };
};

interface EaseLensOptions {
  open: number;
  hovering: boolean;
  deltaMs: number;
}

export const easeLensOpen = ({ open, hovering, deltaMs }: EaseLensOptions) => {
  if (hovering) return 1;

  const weight = 1 - Math.exp(-Math.max(deltaMs, 1) / DITHER_LENS_EASE_MS);
  const next = open - open * weight;

  return next < DITHER_LENS_TOLERANCE ? 0 : next;
};

interface PublishLensOptions {
  surface: HTMLElement;
  centre: DitherImagePoint;
  radii: DitherLensRadii;
  open: number;
}

export const publishLensVariables = ({ surface, centre, radii, open }: PublishLensOptions) => {
  surface.style.setProperty("--dither-light-x", `${Math.round(centre.x)}px`);
  surface.style.setProperty("--dither-light-y", `${Math.round(centre.y)}px`);
  surface.style.setProperty("--dither-lens", `${Math.round(radii.outer)}px`);
  surface.style.setProperty("--dither-lens-core", `${Math.round(radii.core)}px`);
  surface.style.setProperty("--dither-open", `${open}`);
};

export const clearLensVariables = (surface: HTMLElement) => {
  DITHER_LENS_PROPERTIES.forEach((property) => {
    surface.style.removeProperty(property);
  });
};

interface ChaseLightOptions {
  current: DitherImagePoint;
  target: DitherImagePoint;
  deltaMs: number;
}

export const chaseLight = ({ current, target, deltaMs }: ChaseLightOptions) => {
  const weight = 1 - Math.exp(-Math.max(deltaMs, 1) / DITHER_LIGHT_CHASE_MS);
  const next = {
    x: current.x + (target.x - current.x) * weight,
    y: current.y + (target.y - current.y) * weight,
  };
  const settled =
    Math.abs(target.x - next.x) <= DITHER_LIGHT_SETTLE_PX &&
    Math.abs(target.y - next.y) <= DITHER_LIGHT_SETTLE_PX;

  return settled ? { point: target, settled } : { point: next, settled };
};
