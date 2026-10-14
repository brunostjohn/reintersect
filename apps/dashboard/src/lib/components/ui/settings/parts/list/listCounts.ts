import { MEMBER_COUNT_LIMIT } from "@reintersect/zero";

const CAPPED_COUNT_LABEL = "99+";

export const cappedCount = (length: number | undefined) => {
  if (!length) return undefined;
  if (length >= MEMBER_COUNT_LIMIT) return CAPPED_COUNT_LABEL;

  return String(length);
};
