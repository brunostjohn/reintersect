import type { ActivityItemRow } from "@reintersect/zero";
import { ACTIVITY_PAGE_SIZE } from "@reintersect/zero";
import { Array } from "effect";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { activitySubjectJobs } from "@/lib/prefetch/startup/inboxJobs";
import { usePrefetch, useVisiblePrefetch } from "@/lib/prefetch/usePrefetch";
import { activityEntryOf } from "./activityEntry";
import { activityEntryPrefetchJob, activityLikelyPrefetchJobs } from "./activityEntryPrefetch";

interface ActivityPrefetchOptions {
  readonly shown: ReadonlyArray<ActivityItemRow>;
}

export const useActivityPrefetch = ({ shown }: ActivityPrefetchOptions) => {
  const chatEnabled = useCircleChatEnabled();
  const entries = Array.map(shown, activityEntryOf);
  const likely = activityLikelyPrefetchJobs({ entries, chatEnabled });

  usePrefetch(likely);
  usePrefetch(activitySubjectJobs(entries, ACTIVITY_PAGE_SIZE));

  return useVisiblePrefetch((row: ActivityItemRow) =>
    activityEntryPrefetchJob({ entry: activityEntryOf(row), chatEnabled }, "visible"),
  );
};
