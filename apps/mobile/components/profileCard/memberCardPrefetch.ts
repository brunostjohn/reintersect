import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { queries } from "@reintersect/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export const memberCardPrefetchJob = (
  memberId: string,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `member-card:${memberId}`,
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };

    return [
      zero.preload(queries.people.person({ memberId }), options),
      zero.preload(queries.memberProfile.byMember({ memberId }), options),
      zero.preload(queries.customEmoji.workspace({}), options),
    ];
  },
});
