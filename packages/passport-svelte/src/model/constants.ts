import type { PassportBand } from "#types.ts";
import { PassportNodeSchema } from "@reintersect/effect/types/passport";

export const TAU = Math.PI * 2;

export const DAY_MS = 86_400_000;

export const WEEK_MS = 7 * DAY_MS;

export const NODE_TYPES = Object.values(PassportNodeSchema.fields.type.enums);

export const PERSON_TYPE_INDEX = NODE_TYPES.indexOf("person");

export const BANDS = ["self", "mine", "circles", "unexplored"] as const;

export const BAND_INDEX: Readonly<Record<PassportBand, number>> = {
  self: 0,
  mine: 1,
  circles: 2,
  unexplored: 3,
};

export const BAND_SELF = BAND_INDEX.self;

export const BAND_MINE = BAND_INDEX.mine;

export const BAND_CIRCLES = BAND_INDEX.circles;

export const BAND_UNEXPLORED = BAND_INDEX.unexplored;

export const BAND_RADII: Readonly<
  Record<Exclude<PassportBand, "self">, readonly [number, number]>
> = {
  mine: [0.16, 0.4],
  circles: [0.44, 0.68],
  unexplored: [0.72, 0.96],
};
