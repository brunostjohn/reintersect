import type { CircleSignal } from "./circleSignals";
import { CIRCLE_PARTICIPANT_TEAMS_MAX, queries } from "@reintersect/zero";
import { Array, Duration } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { isPeekable } from "./circleRanking";
import { discoverInfoByTeam, discoverOrder } from "./circlesAllRows";

const DAY = Duration.toMillis(Duration.days(1));
const DISCOVER_WINDOW = Duration.toMillis(Duration.days(14));

export const discoverSince = (now: number) => Math.floor(now / DAY) * DAY - DISCOVER_WINDOW;

interface CircleDiscoverOptions {
  readonly signals: ReadonlyArray<CircleSignal>;
  readonly now: number;
  readonly enabled: boolean;
}

export const useCircleDiscover = (options: () => CircleDiscoverOptions) => {
  const teamIds = $derived(
    Array.take(
      Array.map(Array.filter(options().signals, isPeekable), ({ teamId }) => teamId),
      CIRCLE_PARTICIPANT_TEAMS_MAX,
    ),
  );
  const since = $derived(discoverSince(options().now));
  const peopleQuery = useZeroQuery(() =>
    options().enabled ? queries.people.myPeople() : undefined,
  );
  const participantsQuery = useZeroQuery(() =>
    options().enabled && teamIds.length > 0
      ? queries.circles.recentParticipants({ teamIds, since })
      : undefined,
  );
  const knownMemberIds = $derived(
    new Set(
      Array.map(
        Array.filter(peopleQuery.current ?? [], ({ fromChatMessages }) => fromChatMessages != null),
        ({ id }) => id,
      ),
    ),
  );
  const infos = $derived(
    discoverInfoByTeam({ participants: participantsQuery.current ?? [], knownMemberIds }),
  );
  const order = $derived(discoverOrder(infos));

  return {
    get infos() {
      return infos;
    },
    get order() {
      return order;
    },
  };
};
