import type { QueryResultType } from "@reintersect/database/zero";
import type { ChatWatermarks } from "$lib/components/circleChat/chatUnread";
import { queries } from "@reintersect/zero";
import { hasUnreadChat } from "$lib/components/circleChat/chatUnread";
import { useZeroQuery } from "$lib/components/zero";

type CircleMembership = NonNullable<QueryResultType<typeof queries.circles.myCircles>>[number];
type Circle = NonNullable<CircleMembership["team"]>;

interface UseCircleAmbientActivityOptions {
  lastSeenActivityId: string | null;
  team: Pick<Circle, "id" | "messageBoardActivity">;
  chat: ChatWatermarks | null;
}

export const useCircleAmbientActivity = (options: () => UseCircleAmbientActivityOptions) => {
  const latestActivity = $derived(options().team.messageBoardActivity);
  const lastSeenActivityId = $derived(options().lastSeenActivityId);
  const teamId = $derived(options().team.id);
  const chat = $derived(options().chat);
  const hasUnseenLatestActivity = $derived(
    chat === null && latestActivity
      ? lastSeenActivityId === null || latestActivity.id > lastSeenActivityId
      : false,
  );
  const unseenActivityQuery = useZeroQuery(() =>
    hasUnseenLatestActivity
      ? queries.circles.unseenActivityByPost({
          afterActivityId: lastSeenActivityId ?? undefined,
          teamId,
        })
      : undefined,
  );
  const hasUnreadPostActivity = $derived(
    unseenActivityQuery.complete &&
      !unseenActivityQuery.stale &&
      (unseenActivityQuery.current?.some(
        ({ activity, subscribers }) =>
          activity !== undefined &&
          activity.teamId === teamId &&
          (lastSeenActivityId === null || activity.id > lastSeenActivityId) &&
          subscribers?.notificationPreference !== "muted" &&
          (subscribers?.lastSeenActivityId == null || subscribers.lastSeenActivityId < activity.id),
      ) ??
        false),
  );
  const isUnread = $derived(
    chat === null ? hasUnseenLatestActivity && hasUnreadPostActivity : hasUnreadChat(chat),
  );

  return {
    get isUnread() {
      return isUnread;
    },
  };
};
