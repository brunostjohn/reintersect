import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { queries } from "@reintersect/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export const circleGeneralPrefetchJob = (priority: PrefetchPriority): PrefetchJob => ({
  key: "circle-settings:general",
  priority,
  run: (zero) => [zero.preload(queries.modelPool.status(), { ttl: PREFETCH_TTL[priority] })],
});
