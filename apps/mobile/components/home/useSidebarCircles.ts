import type { CirclesAllSignal } from "@/components/circlesAll/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import {
  hasHiddenNews,
  isPinned,
  joinedNothing,
  PIN_ORDER,
  sidebarCircles,
  sidebarExternal,
  sidebarPeeks,
} from "@/components/circlesAll/circleRanking";
import { useCircleSignals } from "@/components/circlesAll/useCircleSignals";
import { captureMobileEvent } from "@/lib/analytics";
import { useActiveCirclesHidden } from "./activeCirclesPreference";
import { queriesSettled, settledKeyOf } from "./querySettled";
import { useFocusRanking } from "./useFrozenRanking";
import { useSidebarPeekOrder } from "./useSidebarPeekOrder";

interface TeamRef {
  readonly teamId: string;
}

const teamIdsOf = (rows: ReadonlyArray<TeamRef>) => Array.map(rows, ({ teamId }) => teamId);

export const useSidebarCircles = () => {
  const circles = useCircleSignals();
  const activePreference = useActiveCirclesHidden();
  const activeHidden = activePreference.hidden;
  const [, waitingDetails] = useQuery(queries.circles.waitingOnMe());
  const [, mentionDetails] = useQuery(queries.circles.myUnreadMentions());
  const { signals, now } = circles;
  const signalsById = new Map(Array.map(signals, (signal) => [signal.teamId, signal] as const));
  const nothingJoined = signals.length > 0 && joinedNothing(signals);
  const peekOrder = useSidebarPeekOrder({ signals, now, enabled: nothingJoined });
  const membershipKey = Array.map(
    signals,
    ({ teamId, joined, pinPosition, muted }) => `${teamId}:${joined}:${pinPosition}:${muted}`,
  ).join("|");
  const ranked = useFocusRanking(
    () => ({
      sidebar: sidebarCircles({ signals, now, currentTeamId: undefined, activeHidden }),
      external: sidebarExternal({ signals, currentTeamId: undefined }),
      peeks: nothingJoined
        ? sidebarPeeks({ signals, currentTeamId: undefined, order: peekOrder.order })
        : [],
    }),
    `${activeHidden}|${settledKeyOf([waitingDetails, mentionDetails])}|${peekOrder.size}|${membershipKey}`,
  );

  const live = (rows: ReadonlyArray<TeamRef>): ReadonlyArray<CirclesAllSignal> =>
    Array.filterMap(rows, ({ teamId }) => Option.fromNullable(signalsById.get(teamId)));

  const active = Array.filter(
    live(ranked.sidebar.active),
    ({ joined }) => joined || !nothingJoined,
  );
  const peeks = live(ranked.peeks);
  const externalTop = live(ranked.external.top);

  const toggleActive = () => {
    const hidden = !activeHidden;

    activePreference.setHidden(hidden);
    captureMobileEvent("sidebar_active_toggled", { hidden });
  };

  return {
    ...circles,
    pinned: Array.sort(Array.filter(signals, isPinned), PIN_ORDER),
    active,
    peeks,
    activeHidden,
    toggleActive,
    hiddenNews: hasHiddenNews({
      signals,
      shownTeamIds: teamIdsOf([...active, ...peeks]),
      external: false,
    }),
    external: {
      top: externalTop,
      seeAll: ranked.external.seeAll,
      hiddenNews: hasHiddenNews({ signals, shownTeamIds: teamIdsOf(externalTop), external: true }),
    },
    hasCircles: Array.some(signals, ({ team }) => !team.external),
    rankingSettled: !circles.loading && queriesSettled([waitingDetails, mentionDetails]),
  };
};

export type SidebarCircles = ReturnType<typeof useSidebarCircles>;
