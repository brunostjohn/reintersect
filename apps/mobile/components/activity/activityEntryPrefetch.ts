import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import type { ActivityEntry } from "./types";
import { queries } from "@reintersect/zero";
import { Array, Match, Option } from "effect";
import { callRecapPrefetchJob } from "@/components/calls/recap/callRecapPrefetch";
import { appLogPrefetchJob } from "@/components/circleChat/apps/appLogPrefetch";
import {
  circleChatPrefetchJob,
  dmPrefetchJob,
} from "@/components/circleChat/circleChatPrefetchJobs";
import { conversationPrefetchJob } from "@/components/posts/conversationPrefetch";
import { settingsPagePrefetchJob } from "@/components/settings/settingsPrefetch";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import { preloadDetailSheet } from "./activityDetailPrefetch";
import { isOwnPromiseItem } from "./activityEntry";
import { activityChatLanding, opensCallRecap, opensDetailSheet } from "./activityHref";

export interface ActivityPrefetchTarget {
  readonly entry: ActivityEntry;
  readonly chatEnabled: boolean;
}

interface PlacedOptions extends ActivityPrefetchTarget {
  readonly priority: PrefetchPriority;
  readonly replyId: string | undefined;
}

const chatCircleOf = ({ entry, chatEnabled }: ActivityPrefetchTarget) =>
  chatEnabled && entry.circle?.chat === true ? entry.circle : null;

const placedConversation = ({ entry, chatEnabled, priority, replyId }: PlacedOptions) =>
  entry.circle === null || entry.postId === null
    ? null
    : conversationPrefetchJob(
        {
          postId: entry.postId,
          teamId: entry.circle.id,
          surface: chatCircleOf({ entry, chatEnabled }) === null ? "legacy" : "chat",
          replyId,
        },
        priority,
      );

const chatMessageJob = (target: ActivityPrefetchTarget, priority: PrefetchPriority) => {
  if (target.entry.postId !== null && target.entry.circle?.chat === true) {
    return placedConversation({ ...target, priority, replyId: target.entry.subjectId });
  }

  return Option.match(activityChatLanding(target.entry), {
    onNone: () => null,
    onSome: (landing) =>
      chatCircleOf(target) === null ? null : circleChatPrefetchJob(landing, priority),
  });
};

const callJob = (target: ActivityPrefetchTarget, priority: PrefetchPriority) => {
  if (target.entry.circle === null || target.entry.postId === null) return null;
  if (opensCallRecap(target.entry)) return callRecapPrefetchJob(target.entry.subjectId, priority);

  return placedConversation({ ...target, priority, replyId: undefined });
};

const appStreamJob = (target: ActivityPrefetchTarget, priority: PrefetchPriority) => {
  const circle = chatCircleOf(target);

  return circle === null
    ? null
    : appLogPrefetchJob(
        { teamId: circle.id, slug: circle.slug, streamId: target.entry.subjectId },
        priority,
      );
};

const promiseSheetJob = (promiseId: string, priority: PrefetchPriority): PrefetchJob => ({
  key: `activityPromise:${promiseId}`,
  priority,
  run: (zero) => [
    zero.preload(queries.dmExtras.promise({ id: promiseId }), { ttl: PREFETCH_TTL[priority] }),
  ],
});

const detailSheetJob = (entry: ActivityEntry, priority: PrefetchPriority): PrefetchJob => ({
  key: `activityDetail:${entry.id}`,
  priority,
  run: (zero) => preloadDetailSheet({ zero, entry, priority }),
});

const destinationJob = (target: ActivityPrefetchTarget, priority: PrefetchPriority) => {
  const { entry } = target;

  if (isOwnPromiseItem(entry)) return promiseSheetJob(entry.subjectId, priority);
  if (opensDetailSheet(entry)) return detailSheetJob(entry, priority);

  return Match.value(entry.subjectKind).pipe(
    Match.whenOr("conversation", "decision", () =>
      placedConversation({ ...target, priority, replyId: entry.target ?? undefined }),
    ),
    Match.when("chatMessage", () => chatMessageJob(target, priority)),
    Match.when("dm", () => dmPrefetchJob(entry.subjectId, priority)),
    Match.when("agentChat", () =>
      agentConversationPrefetchJob(
        { conversationId: entry.subjectId, conversationType: entry.agentKind },
        priority,
      ),
    ),
    Match.when("call", () => callJob(target, priority)),
    Match.when("integration", () => settingsPagePrefetchJob("integrations", priority)),
    Match.when("appStream", () => appStreamJob(target, priority)),
    Match.when("moveRequest", () =>
      entry.actor === null ? null : dmPrefetchJob(entry.actor.id, priority),
    ),
    Match.orElse(() => null),
  );
};

export const activityEntryPrefetchJob = (
  target: ActivityPrefetchTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob | null => {
  const destination = destinationJob(target, priority);
  if (destination === null) return null;

  const { id } = target.entry;

  return {
    key: `activity:${id}`,
    priority,
    run: (zero) => [
      zero.preload(queries.activity.row({ id }), { ttl: PREFETCH_TTL[priority] }),
      ...destination.run(zero),
    ],
  };
};

export const ACTIVITY_LIKELY_PREFETCH_COUNT = 8;

interface LikelyPrefetchOptions {
  readonly entries: ReadonlyArray<ActivityEntry>;
  readonly chatEnabled: boolean;
}

export const activityLikelyPrefetchJobs = ({ entries, chatEnabled }: LikelyPrefetchOptions) =>
  Array.filterMap(
    Array.take(
      Array.filter(entries, ({ unread }) => unread),
      ACTIVITY_LIKELY_PREFETCH_COUNT,
    ),
    (entry) => Option.fromNullable(activityEntryPrefetchJob({ entry, chatEnabled }, "likely")),
  );
