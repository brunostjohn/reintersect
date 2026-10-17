import type { CirclesAllSignal } from "@/components/circlesAll/types";
import { useQuery } from "@reintersect/database/zero/react";
import { CIRCLE_PARTICIPANT_TEAMS_MAX, queries } from "@reintersect/zero";
import { Array, Duration, Option } from "effect";
import { isPeekable } from "@/components/circlesAll/circleRanking";
import { discoverInfoByTeam, discoverOrder } from "@/components/circlesAll/circlesAllRows";

const DAY_MS = Duration.toMillis(Duration.days(1));
const DISCOVER_WINDOW_MS = Duration.toMillis(Duration.days(14));

interface SidebarPeekOrderOptions {
  readonly signals: ReadonlyArray<CirclesAllSignal>;
  readonly now: number;
  readonly enabled: boolean;
}

export const useSidebarPeekOrder = ({ signals, now, enabled }: SidebarPeekOrderOptions) => {
  const teamIds = Array.take(
    Array.filterMap(signals, (signal) =>
      isPeekable(signal) ? Option.some(signal.teamId) : Option.none(),
    ),
    CIRCLE_PARTICIPANT_TEAMS_MAX,
  );
  const since = Math.floor(now / DAY_MS) * DAY_MS - DISCOVER_WINDOW_MS;
  const [people] = useQuery(enabled && queries.people.myPeople());
  const [participants] = useQuery(
    enabled &&
      Array.isNonEmptyReadonlyArray(teamIds) &&
      queries.circles.recentParticipants({ teamIds, since }),
  );
  const knownMemberIds = new Set(
    Array.filterMap(people ?? [], ({ id, fromChatMessages }) =>
      fromChatMessages == null ? Option.none() : Option.some(id),
    ),
  );
  const infos = discoverInfoByTeam({ participants: participants ?? [], knownMemberIds });

  return { order: discoverOrder(infos), size: infos.size };
};
