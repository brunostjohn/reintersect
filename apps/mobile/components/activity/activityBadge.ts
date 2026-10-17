import { m } from "@reintersect/copy/messages";
import { NEEDS_YOU_BADGE_CAP } from "@reintersect/effect/schema";

export const formatNeedsYouBadge = (count: number) => {
  if (count <= 0) return undefined;

  return count > NEEDS_YOU_BADGE_CAP ? m.activity_badge_cap() : String(count);
};
