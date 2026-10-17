import type { QueryResultType } from "@reintersect/database/zero";
import type { HomeTeam } from "@/components/home/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";

type UnseenActivityRow = QueryResultType<typeof queries.circles.unseenActivityByPost>[number];

interface CircleAmbientActivityOptions {
  team: Pick<HomeTeam, "id" | "messageBoardActivity">;
  lastSeenActivityId: string | null;
}

export const useCircleAmbientState = ({
  team,
  lastSeenActivityId,
}: CircleAmbientActivityOptions) => {
  const latestActivity = team.messageBoardActivity;
  const hasUnseenLatestActivity =
    latestActivity !== undefined &&
    (lastSeenActivityId === null || latestActivity.id > lastSeenActivityId);
  const [rows, details] = useQuery(
    hasUnseenLatestActivity &&
      queries.circles.unseenActivityByPost({
        afterActivityId: lastSeenActivityId ?? undefined,
        teamId: team.id,
      }),
  );

  const isUnreadRow = ({ activity, subscribers }: UnseenActivityRow) =>
    activity !== undefined &&
    activity.teamId === team.id &&
    (lastSeenActivityId === null || activity.id > lastSeenActivityId) &&
    subscribers?.notificationPreference !== "muted" &&
    (subscribers?.lastSeenActivityId == null || subscribers.lastSeenActivityId < activity.id);

  return {
    possible: hasUnseenLatestActivity,
    unread:
      hasUnseenLatestActivity && details.type === "complete" && Array.some(rows ?? [], isUnreadRow),
  };
};

export const useCircleAmbientActivity = (options: CircleAmbientActivityOptions) =>
  useCircleAmbientState(options).unread;
