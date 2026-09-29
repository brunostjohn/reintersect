import { withoutTypographicDashes } from "@reintersect/effect/schema";

const SPACED_DASH = /[ \t\u00a0]*,?[ \t\u00a0]+(?:[\u2013\u2014]|--)[ \t\u00a0]+/gu;

export const scrubDashes = (text: string) =>
  withoutTypographicDashes(text.replace(SPACED_DASH, ", "));
