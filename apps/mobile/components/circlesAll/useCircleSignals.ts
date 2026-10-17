import type { CircleMembershipInput } from "./circleSignals";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Duration } from "effect";
import { useNow } from "@/components/calls/useNow";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";
import { useUnreadCounts } from "@/hooks/useUnreadCounts";
import { buildCircleSignals } from "./circleSignals";

const CIRCLE_SIGNALS_TICK_MS = Duration.toMillis(Duration.minutes(1));

export const useCircleSignals = () => {
  const [memberships, details] = useQuery(queries.circles.myCircles());
  const [waiting] = useQuery(queries.circles.waitingOnMe());
  const [mentions] = useQuery(queries.circles.myUnreadMentions());
  const { circleCounts } = useUnreadCounts();
  const chatEnabled = useCircleChatFlag() === true;
  const now = useNow(CIRCLE_SIGNALS_TICK_MS);

  const signalsOf = <M extends CircleMembershipInput>(rows: ReadonlyArray<M>) =>
    buildCircleSignals({
      memberships: rows,
      waiting,
      mentions,
      unreadCounts: circleCounts,
      chatEnabled,
      now,
    });

  const retry = () => {
    if (details.type === "error") details.retry();
  };

  return {
    signals: signalsOf(memberships),
    signalsOf,
    now,
    chatEnabled,
    loading: details.type === "unknown" && memberships.length === 0,
    failed: details.type === "error" && memberships.length === 0,
    retry,
  };
};

export type CircleSignals = ReturnType<typeof useCircleSignals>;
