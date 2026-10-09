import { Number } from "effect";

export const LAND_FROM_MS = 800;

export const LAND_SPAN_MS = 3000;

export const GROW_MS = 320;

export const ARRIVE_MS = 260;

export const INTRO_END_MS = 4900;

export const INTRO_TAIL_MS = 1400;

export const GROWTH_FROM_MS = 1120;

export const GROWTH_SPAN_MS = 3000;

export const GROWTH_STEPS = 8;

export const REDUCED_INTRO_MS = 1_000_000_000;

const clampUnit = Number.clamp({ minimum: 0, maximum: 1 });

export const arrival = (landAtMs: number, introMs: number) =>
  clampUnit((introMs - landAtMs - GROW_MS) / ARRIVE_MS);
