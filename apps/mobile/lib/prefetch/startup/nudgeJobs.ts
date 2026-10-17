import type { PrefetchJob, Zero } from "@/lib/prefetch/types";
import { queries } from "@reintersect/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

const NUDGE_SIGNAL_LIMIT = 1;

export const conversationNudgeSignalsJob = () =>
  ({
    key: "nudges:conversation-signals",
    priority: "likely",
    run: (zero: Zero) => {
      const options = { ttl: PREFETCH_TTL.likely };
      const limit = { limit: NUDGE_SIGNAL_LIMIT };

      return [
        zero.preload(queries.decisions.resolvedByMe(limit), options),
        zero.preload(queries.ai.executedByMe(limit), options),
        zero.preload(queries.decisions.anyVisible(limit), options),
        zero.preload(queries.ai.anyExecuteVisible(limit), options),
        zero.preload(queries.people.meMember(), options),
      ];
    },
  }) satisfies PrefetchJob;
