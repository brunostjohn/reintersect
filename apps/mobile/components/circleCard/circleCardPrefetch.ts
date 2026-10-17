import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { getCircleMembersCountQuery, queries } from "@reintersect/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export const circleCardPrefetchJob = (
  slug: string,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `circle-card:${slug}`,
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };

    return [
      zero.preload(queries.circles.thisCircle({ circleSlug: slug }), options),
      zero.preload(queries.circles.meMember({ teamSlug: slug }), options),
      zero.preload(getCircleMembersCountQuery({ circleSlug: slug }), options),
    ];
  },
});
