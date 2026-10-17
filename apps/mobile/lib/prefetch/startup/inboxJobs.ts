import type { ActivityEntry } from "@/components/activity/types";
import type { PrefetchJob, Zero } from "@/lib/prefetch/types";
import { getInitialActivityNeedsYouQuery, queries } from "@reintersect/zero";
import { Array } from "effect";
import { activityEntryOf, isOwnPromiseItem } from "@/components/activity/activityEntry";
import { PrefetchJobSet } from "@/lib/prefetch/jobSet";
import { prefetchScheduler } from "@/lib/prefetch/scheduler";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import { personJob } from "./personJobs";

export const ACTIVITY_SUBJECT_LIMIT = 12;

export const NOTIFICATIONS_INBOX_PAGE_SIZE = 30;

const LIKELY = { ttl: PREFETCH_TTL.likely };

const promiseJob = (id: string) =>
  ({
    key: `activity-promise:${id}`,
    priority: "likely",
    run: (zero: Zero) => [zero.preload(queries.dmExtras.promise({ id }), LIKELY)],
  }) satisfies PrefetchJob;

const moveRequestJob = (id: string) =>
  ({
    key: `activity-move-request:${id}`,
    priority: "likely",
    run: (zero: Zero) => [zero.preload(queries.dmExtras.moveRequest({ id }), LIKELY)],
  }) satisfies PrefetchJob;

const relatedCardJob = (postId: string) =>
  ({
    key: `activity-related-card:${postId}`,
    priority: "likely",
    run: (zero: Zero) => [zero.preload(queries.circleChat.relatedCard({ postId }), LIKELY)],
  }) satisfies PrefetchJob;

const subjectJobsOf = (entry: ActivityEntry) => [
  ...(isOwnPromiseItem(entry) ? [promiseJob(entry.subjectId)] : []),
  ...(entry.subjectKind === "chatMessage" && entry.postId !== null
    ? [relatedCardJob(entry.postId)]
    : []),
  ...(entry.subjectKind === "moveRequest" ? [moveRequestJob(entry.subjectId)] : []),
  ...(entry.subjectKind === "dm" && entry.actor?.id !== entry.subjectId
    ? [personJob({ personId: entry.subjectId, priority: "likely" })]
    : []),
];

export const activitySubjectJobs = (
  entries: ReadonlyArray<ActivityEntry>,
  limit: number = ACTIVITY_SUBJECT_LIMIT,
) => Array.take(Array.flatMap(entries, subjectJobsOf), limit);

export const activitySubjectsJob = () =>
  ({
    key: "activity-tab:needs-you:subjects",
    priority: "likely",
    run: (zero: Zero) => {
      const view = zero.materialize(getInitialActivityNeedsYouQuery(), LIKELY);
      const subjects = new PrefetchJobSet(prefetchScheduler);
      const unsubscribe = view.addListener((rows) =>
        subjects.sync(zero, activitySubjectJobs(Array.map(rows, activityEntryOf))),
      );

      return [
        {
          cleanup: () => {
            unsubscribe();
            view.destroy();
            subjects.releaseAll();
          },
        },
      ];
    },
  }) satisfies PrefetchJob;

interface NotificationsPageOptions {
  readonly isArchived: boolean;
  readonly isRead: boolean;
  readonly limit: number;
}

export const notificationsPage = ({ isArchived, isRead, limit }: NotificationsPageOptions) =>
  queries.notifications.paginated({ dir: "backward", isArchived, isRead, limit, start: null });

export const notificationsInboxPage = () =>
  notificationsPage({ isArchived: false, isRead: true, limit: NOTIFICATIONS_INBOX_PAGE_SIZE });

export const notificationsJob = () =>
  ({
    key: "notifications:inbox",
    priority: "likely",
    run: (zero: Zero) => [
      zero.preload(queries.notifications.badge({ isArchived: false }), LIKELY),
      zero.preload(queries.notifications.badge({ isArchived: true }), LIKELY),
      zero.preload(queries.notifications.touchingMyWork({ isArchived: false }), LIKELY),
      zero.preload(notificationsInboxPage(), LIKELY),
    ],
  }) satisfies PrefetchJob;
