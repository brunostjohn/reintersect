import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { queries } from "@reintersect/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export const callRecapPrefetchJob = (
  callId: string,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `call-recap:${callId}`,
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };

    return [
      zero.preload(queries.calls.byId({ callId }), options),
      zero.preload(queries.calls.mirrorById({ mirrorId: callId }), options),
      zero.preload(queries.calls.reference({ callId }), options),
      zero.preload(queries.calls.debrief({ callId }), options),
    ];
  },
});
