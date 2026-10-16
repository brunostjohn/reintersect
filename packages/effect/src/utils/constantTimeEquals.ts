import { timingSafeEqual } from "node:crypto";

export const constantTimeEquals = (left: Uint8Array, right: Uint8Array) =>
  left.length === right.length && timingSafeEqual(left, right);
