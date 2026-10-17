import type { PrefetchJob, PrefetchPriority, PreloadHandle, Zero } from "@/lib/prefetch/types";
import { getInitialActivityNeedsYouQuery, queries } from "@reintersect/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import { activityEntryOf } from "./activityEntry";
import { activityEntryPrefetchJob } from "./activityEntryPrefetch";

export const activityNeedsYouPrefetchJob = (
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: "activity-tab:needs-you",
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };

    return [
      zero.preload(getInitialActivityNeedsYouQuery(), options),
      zero.preload(queries.activity.needsYouCount(), options),
    ];
  },
});

export interface ActivitySubjectTarget {
  readonly subjectKey: string;
  readonly chatEnabled: boolean;
}

interface SubjectLandingOptions extends ActivitySubjectTarget {
  readonly zero: Zero;
  readonly priority: PrefetchPriority;
}

interface LandingHold {
  id: string | null;
  handles: ReadonlyArray<PreloadHandle>;
}

const preloadSubjectLanding = ({
  zero,
  subjectKey,
  chatEnabled,
  priority,
}: SubjectLandingOptions) => {
  const view = zero.materialize(queries.activity.bySubject({ subjectKey }), {
    ttl: PREFETCH_TTL[priority],
  });
  const hold: LandingHold = { id: null, handles: [] };
  const release = () => {
    for (const { cleanup } of hold.handles) cleanup();
  };
  const unsubscribe = view.addListener((row) => {
    if (row === undefined || row.id === hold.id) return;

    const job = activityEntryPrefetchJob({ entry: activityEntryOf(row), chatEnabled }, priority);

    release();
    hold.id = row.id;
    hold.handles = job === null ? [] : job.run(zero);
  });

  return {
    cleanup: () => {
      unsubscribe();
      view.destroy();
      release();
    },
  };
};

export const activitySubjectPrefetchJob = (
  { subjectKey, chatEnabled }: ActivitySubjectTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `activity-subject:${subjectKey}`,
  priority,
  run: (zero) => [
    ...activityNeedsYouPrefetchJob(priority).run(zero),
    preloadSubjectLanding({ zero, subjectKey, chatEnabled, priority }),
  ],
});
