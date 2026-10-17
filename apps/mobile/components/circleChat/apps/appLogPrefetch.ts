import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { APP_STREAM_LOG_PAGE_SIZE, queries } from "@reintersect/zero";
import { appLogPageQuery } from "@/components/circleChat/views/circleViewQueries";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import { appLogQueryArgs } from "./appLogFilters";

export interface AppLogTarget {
  readonly teamId: string;
  readonly slug: string;
  readonly streamId?: string;
}

const linkedStreams = (streamId: string | undefined) => (streamId === undefined ? [] : [streamId]);

export const appLogPrefetchJob = (
  { teamId, slug, streamId }: AppLogTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `app-log:${teamId}:${streamId ?? ""}`,
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };
    const streams = linkedStreams(streamId);

    return [
      zero.preload(queries.circles.thisCircle({ circleSlug: slug }), options),
      zero.preload(queries.circleChat.membership({ teamId }), options),
      zero.preload(queries.appStreams.forCircle({ teamId }), options),
      zero.preload(queries.circleChat.recentCards({ teamId }), options),
      zero.preload(
        appLogPageQuery({
          teamId,
          args: appLogQueryArgs({ filters: { streams, query: "" }, streamIds: streams }),
          limit: APP_STREAM_LOG_PAGE_SIZE,
        }),
        options,
      ),
    ];
  },
});
