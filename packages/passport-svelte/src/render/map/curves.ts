import { Number } from "effect";
import { makeEaseSampler } from "./easeSampler";

export interface LerpOptions {
  readonly from: number;
  readonly to: number;
  readonly t: number;
}

export interface SmoothstepOptions {
  readonly from: number;
  readonly to: number;
  readonly x: number;
}

export const clampUnit = Number.clamp({ minimum: 0, maximum: 1 });

export const lerp = ({ from, to, t }: LerpOptions) => from + (to - from) * t;

export const smoothstep = ({ from, to, x }: SmoothstepOptions) => {
  const t = clampUnit((x - from) / (to - from));

  return t * t * (3 - 2 * t);
};

export const easeOutCubic = (t: number) => 1 - (1 - clampUnit(t)) ** 3;

export const easeInOutCubic = (t: number) => {
  const x = clampUnit(t);

  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
};

const easeOutSampler = makeEaseSampler([0.23, 1, 0.32, 1]);

export const EASE_OUT = (t: number) => easeOutSampler(clampUnit(t));
