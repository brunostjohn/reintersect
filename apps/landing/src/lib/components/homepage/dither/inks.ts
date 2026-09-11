import type { DitherInk } from "./types";

export const ink = (hex: string, alpha: number): DitherInk => {
  const channel = (offset: number) =>
    (Number.parseInt(hex.slice(offset, offset + 2), 16) / 255) * alpha;

  return [channel(1), channel(3), channel(5), alpha];
};

export const inkToCss = ([red, green, blue, alpha]: DitherInk) => {
  const channel = (value: number) => Math.round((value / alpha) * 255);

  return `rgb(${channel(red)} ${channel(green)} ${channel(blue)} / ${alpha})`;
};
