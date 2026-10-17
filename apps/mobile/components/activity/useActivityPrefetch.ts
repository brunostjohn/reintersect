import type { ActivityItemRow } from "@reintersect/zero";
import { ACTIVITY_PAGE_SIZE } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { activitySubjectJobs } from "@/lib/prefetch/startup/inboxJobs";
import { usePrefetch, useVisiblePrefetch } from "@/lib/prefetch/usePrefetch";
import { activityEntryOf } from "./activityEntry";
import { activityEntryPrefetchJob } from "./activityEntryPrefetch";

export const ACTIVITY_LIKELY_PREFETCH_COUNT = 5;

const ACTIVITY_LIKELY_SCAN_COUNT = ACTIVITY_LIKELY_PREFETCH_COUNT * 2;

interface ActivityPrefetchOptions {
  readonly needsYou: ReadonlyArray<ActivityItemRow> | undefined;
  readonly shown: ReadonlyArray<ActivityItemRow>;
}

export const useActivityPrefetch = ({ needsYou, shown }: ActivityPrefetchOptions) => {
  const chatEnabled = useCircleChatEnabled();
  const likely = Array.take(
    Array.filterMap(Array.take(needsYou ?? [], ACTIVITY_LIKELY_SCAN_COUNT), (row) =>
      Option.fromNullable(
        activityEntryPrefetchJob({ entry: activityEntryOf(row), chatEnabled }, "likely"),
      ),
    ),
    ACTIVITY_LIKELY_PREFETCH_COUNT,
  );

  usePrefetch(likely);
  usePrefetch(activitySubjectJobs(Array.map(shown, activityEntryOf), ACTIVITY_PAGE_SIZE));

  return useVisiblePrefetch((row: ActivityItemRow) =>
    activityEntryPrefetchJob({ entry: activityEntryOf(row), chatEnabled }, "visible"),
  );
};
